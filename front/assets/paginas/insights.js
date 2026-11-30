import { buscarUso, dinheiro, numPct, usoDaExecucao, reiniciaTxt, lerPlanoAgora, DE_ONDE } from '../clientes/uso.js';
import { ponte } from '../ponte.js';
// Insights: uso e custo do Claude, no molde do Insights/Pulse — período, números do período, gasto por dia empilhado por
// modelo, execuções por skill/rotina, tetos e as recomendações do Claude para gastar menos (no molde dos alertas do Dependabot).
const DIA = 864e5;
const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MODELOS = [['haiku', 'Haiku'], ['sonnet', 'Sonnet'], ['opus', 'Opus']];
const num = (v, c = 2) => v.toFixed(c).replace('.', ',');

// ------------------------------------------------------------------ dados de exemplo (determinísticos): 60 dias, do mais velho ao de hoje
function gerarDias(gastoSemana) {
  const hoje = new Date(); hoje.setHours(12, 0, 0, 0);
  const dias = Array.from({ length: 60 }, (_, k) => {
    const atras = 59 - k, d = new Date(hoje.getTime() - atras * DIA), ds = d.getDay(), fds = ds === 0 || ds === 6;
    const onda = (f, o) => (Math.sin(k * f + o) + 1) / 2;
    return { d, atras,
      haiku: (fds ? 0.05 : 0.09) + onda(1.3, 0.4) * 0.05,
      sonnet: 0.42 + onda(0.9, 1.7) * 0.3 + (ds === 5 ? 0.08 : 0),
      opus: 0.09 + (ds === 1 ? 0.31 : 0) + onda(2.1, 0.2) * (fds ? 0.04 : 0.16),
      exec: Math.round((fds ? 9 : 13) + onda(1.1, 2.2) * 4),
      falhas: (k * 7 + 3) % 11 === 0 || atras === 0 ? 1 : (k * 5) % 17 === 0 ? 2 : 0,
    };
  });
  // os últimos 7 dias fecham com o gasto da semana que a loja mostra no Início
  const s7 = dias.slice(-7).reduce((s, x) => s + x.haiku + x.sonnet + x.opus, 0), f = gastoSemana / s7;
  dias.forEach((x) => { x.haiku *= f; x.sonnet *= f; x.opus *= f; x.total = x.haiku + x.sonnet + x.opus; });
  return dias;
}
// execuções e custo por skill/rotina numa semana típica (o período escala isto)
const FLUXOS = [
  ['Vigia de passagens', 'rotina', 28, 3.08, 8], ['/triagem-email', 'skill', 12, 0.13, 12], ['Vigia de preços', 'rotina', 14, 0.56, 6],
  ['pedidos avulsos', 'pedido', 15, 0.6, 9], ['Resumo do dia', 'rotina', 7, 0.21, 5], ['/diario', 'skill', 7, 0.63, 10],
  ['/agendar', 'skill', 3, 0.03, 6], ['/compras', 'skill', 3, 0.06, 20], ['/planejar-semana', 'skill', 2, 0.62, 40],
  ['/check-financas', 'skill', 2, 0.04, 25], ['/pagar-contas', 'skill', 2, 0.04, 10], ['/revisar-habitos', 'skill', 1, 0.05, 15],
];
// quando o Claude trabalha: [dia da semana][hora] → 0..4
const HORAS = Array.from({ length: 7 }, (_, ds) => Array.from({ length: 24 }, (_, h) => {
  const util = ds >= 1 && ds <= 5;
  let n = [0, 6, 12, 18].includes(h) ? 2 : 0;       // as vigias, de 6 em 6 h
  if (h === 7) n += 1;                               // Resumo do dia
  if (h === 8 && util) n += 2;                       // /triagem-email
  if (h === 22) n += 2;                              // /diario
  if (h === 18 && ds === 5) n += 1;                  // /check-financas
  if (util && h >= 9 && h <= 17) n += (h * 3 + ds * 5) % 4 === 0 ? 2 : (h + ds) % 3 === 0 ? 1 : 0; // os seus pedidos
  if (ds === 0 && h === 19) n += 2;                  // /revisar-habitos e /planejar-semana
  return Math.min(4, n);
}));
// recomendações (o estado fica em memória enquanto a página está aberta)
const RECS = [
  { id: 'resumo-haiku', nivel: 'alta', eco: 1.1, tit: 'Rotear o Resumo do dia para o Haiku', txt: 'O resumo junta agenda, tempo e tarefas: não precisa do Sonnet. Em 30 dias, o Haiku acertaria os mesmos 30 resumos.', afeta: 'rotina Resumo do dia', de: 'Sonnet · médio', para: 'Haiku · baixo' },
  { id: 'vigia-12h', nivel: 'alta', eco: 1.54, tit: 'Vigia de passagens de 12 em 12 h', txt: 'Ela é 45% do gasto da semana e o preço só mudou em 6 das últimas 28 buscas. Com duas buscas por dia você ainda pega a queda no mesmo dia.', afeta: 'rotina Vigia de passagens', de: 'a cada 6 h', para: 'a cada 12 h' },
  { id: 'juntar-7h', nivel: 'media', eco: 0.4, tit: 'Juntar as duas rotinas da manhã', txt: 'O Resumo do dia (07:00) e a /triagem-email (08:30) leem o mesmo contexto. Numa execução só, o contexto é lido uma vez e você recebe tudo junto às 07:00.', afeta: 'rotinas Resumo do dia e /triagem-email', de: '2 execuções', para: '1 execução às 07:00' },
  { id: 'diario-esforco', nivel: 'media', eco: 0.35, tit: 'Esforço médio no /diario em dias curtos', txt: 'Em 4 de 7 noites a entrada teve menos de 5 linhas. O esforço alto só rende quando há o que analisar.', afeta: 'skill /diario', de: 'Opus · alto sempre', para: 'Opus · médio se a entrada for curta' },
  { id: 'cache-1h', nivel: 'baixa', eco: 0.25, tit: 'Cache de 1 hora para o CLAUDE.md da raiz', txt: 'Ele é lido em todas as execuções. Com o cache de 1 hora, as rotinas da manhã reaproveitam a leitura umas das outras: o cache sobe de 37% para cerca de 55%.', afeta: 'todas as execuções', de: 'cache de 5 min', para: 'cache de 1 h' },
].map((r) => ({ ...r, estado: 'aberta' }));
const TETOS = [
  ['Esta semana', null, null, 'config/tetos'], ['Hoje', 1.12, 3.0, 'config/tetos'], ['Vigia de preços · mês', 4.0, 5.0, 'rotinas'],
  ['Vigia de passagens · mês', 6.2, 10.0, 'rotinas'], ['/diario · mês', 2.52, 4.0, 'skills'],
];

let periodo = '7', abaRec = 'aberta';

/** Sem a ponte (o protótipo aberto por um servidor de arquivos): os dados de exemplo, como antes. */
function renderPrototipo(el, app) {
  const { loja, svg, esc, usd, ha, st } = app;
  const dias = gerarDias(loja.uso.gastoSemana);
  const NOMES = { 7: 'últimos 7 dias', 30: 'últimos 30 dias', mes: 'novembro' };

  el.innerHTML = `
    <div class="titulo-pag"><h1>Insights</h1>
      <div class="acoes"><div class="seg" id="ins-periodo" data-tour="ins.periodo"><button data-p="7">7 dias</button><button data-p="30">30 dias</button><button data-p="mes">Mês</button></div></div></div>
    <div id="ins-pulso" data-tour="ins.pulso"></div>
    <div class="ins-cartoes" id="ins-cartoes" data-tour="ins.numeros"></div>
    <div class="colunas" style="margin-top:24px">
      <div class="pilha g">
        <section class="caixa" data-tour="ins.gasto"><div class="caixa-cab">${svg('bars')}Uso do plano por dia <span class="ins-leg direita">${MODELOS.map(([k, n]) => `<span><i class="ins-pt ${k}"></i>${n}</span>`).join('')}</span></div>
          <div class="caixa-corpo"><div class="p suave ins-dica" id="ins-dia"></div><div id="ins-graf"></div></div></section>
        <section class="caixa" data-tour="ins.recs"><div class="caixa-cab">${svg('sparkle', 'ins-ic-marca')}Recomendações do Claude
          <div class="ins-rec-abas direita" id="ins-rec-abas"></div></div><div id="ins-recs"></div></section>
        <section class="caixa" data-tour="ins.fluxos"><div class="caixa-cab">${svg('zap')}Execuções por skill e rotina <span class="suave p direita" style="font-weight:400" id="ins-fl-n"></span></div>
          <div class="caixa-corpo" id="ins-fluxos"></div></section>
        <section class="caixa" data-tour="ins.caras"><div class="caixa-cab">${svg('coins')}Execuções que mais usaram o plano <a class="direita p" style="font-weight:400" href="#/atividade">ver toda a atividade</a></div><div id="ins-caras"></div></section>
      </div>
      <aside class="lateral">
        <section data-tour="ins.tetos"><h3>${svg('shield')}Tetos <a class="direita p" style="font-weight:400" href="#/config/tetos">ajustar</a></h3><div class="pilha" id="ins-tetos" style="gap:12px"></div></section>
        <section data-tour="ins.modelos"><h3>Modelos <span class="suave p" style="font-weight:400">pelo uso do plano</span></h3><div id="ins-mix"></div></section>
        <section data-tour="ins.horas"><h3>Quando o Claude trabalha</h3><div class="ins-horas" id="ins-horas"></div>
          <p class="p suave" style="margin-top:8px">As colunas cheias são as rotinas (vigias de 6 em 6 h, resumo às 7 h, diário às 22 h). O miolo do dia são os seus pedidos.</p></section>
        <section data-tour="ins.cache"><h3>Cache</h3><div id="ins-cache"></div></section>
      </aside>
    </div>`;

  const janela = () => {
    if (periodo === 'mes') { const n = new Date().getDate(); return [dias.slice(-n), dias.slice(-2 * n, -n)]; }
    const n = +periodo; return [dias.slice(-n), dias.slice(-2 * n, -n)];
  };
  const soma = (l, f) => l.reduce((s, x) => s + f(x), 0);
  const delta = (a, b, menorMelhor = true) => {
    if (!b) return '';
    const p = Math.round(((a - b) / b) * 100);
    if (!p) return `<span class="ins-delta">igual ao período anterior</span>`;
    return `<span class="ins-delta ${(p < 0) === menorMelhor ? 'bom' : 'ruim'}">${svg('arrowup', p < 0 ? 'vira' : '')}${Math.abs(p)}% <span class="suave">vs. período anterior</span></span>`;
  };

  function desenhar() {
    const [atual, antes] = janela(), n = atual.length;
    el.querySelectorAll('#ins-periodo button').forEach((b) => b.classList.toggle('on', b.dataset.p === periodo));
    const gasto = soma(atual, (x) => x.total), gastoA = soma(antes, (x) => x.total);
    const execs = soma(atual, (x) => x.exec), execsA = soma(antes, (x) => x.exec);
    const falhas = soma(atual, (x) => x.falhas), sucesso = (1 - falhas / execs) * 100, sucessoA = (1 - soma(antes, (x) => x.falhas) / execsA) * 100;
    // execuções por fluxo: a semana típica escalada para o período, fechando com o total de execuções e de gasto
    const fx = FLUXOS.map(([nome, tipo, runs, custo, minutos]) => ({ nome, tipo, minutos, runs: Math.max(1, Math.round((runs / 96) * execs)), custo }));
    fx[0].runs += execs - soma(fx, (f) => f.runs);
    const cTot = soma(fx, (f) => f.custo); fx.forEach((f) => { f.custo = (f.custo / cTot) * gasto; });
    const minutos = soma(fx, (f) => f.runs * f.minutos), aprov = Math.round(execs * 0.146), recus = Math.max(1, Math.round(aprov * 0.14));
    const cache = loja.uso.cache, ecoCache = gasto * 0.31;

    el.querySelector('#ins-pulso').innerHTML = `<div class="aviso ins-pulso">${svg('pulso', 'st feito')}<div>Em <b>${NOMES[periodo]}</b>, o Claude fez <b>${execs} execuções</b> de <b>${fx.length} skills e rotinas</b>, com <b>${falhas} ${falhas === 1 ? 'falha' : 'falhas'}</b>.
      Parou <b>${aprov} vezes</b> para pedir o seu ok (${aprov - recus} aprovadas, ${recus} recusadas) e alterou <b>${Math.round(execs * 0.43)} arquivos</b> da <a href="#/memoria/historico">memória</a>.</div></div>`;

    const semanal = periodo === '7';
    el.querySelector('#ins-cartoes').innerHTML = [
      ['Uso do plano', usd(gasto), semanal ? 'do limite da semana' : `${usd(gasto / n)} por dia, em média`, delta(gasto, gastoA)],
      ['Execuções', execs, `${num(execs / n, 1)} por dia`, delta(execs, execsA, false)],
      ['Taxa de sucesso', `${num(sucesso, 1)}%`, `${falhas} ${falhas === 1 ? 'falha' : 'falhas'}, a maioria em conectores`, delta(sucesso, sucessoA, false)],
      ['Tempo que você poupou', `${Math.floor(minutos / 60)} h ${String(minutos % 60).padStart(2, '0')}`, 'estimativa: o tempo que cada tarefa levaria à mão', ''],
      ['Cache', `${cache}%`, `das leituras vieram do cache: ${usd(ecoCache)} a menos`, ''],
    ].map(([k, v, sub, d]) => `<div class="cartao ins-cartao"><span class="p suave">${k}</span><b class="ins-valor">${v}</b><span class="p suave">${sub}</span>${d}</div>`).join('');

    // gasto por dia, empilhado por modelo
    const max = Math.max(...atual.map((x) => x.total)), teto = Math.ceil(max * 5) / 5 || 1;
    const passo = n <= 7 ? 1 : n <= 16 ? 2 : 5;
    el.querySelector('#ins-graf').innerHTML = `<div class="ins-graf" role="img" aria-label="Uso por dia em ${NOMES[periodo]}, empilhado por modelo">
      <div class="ins-eixo"><span>${usd(teto)}</span><span>${usd(teto / 2)}</span><span>0</span></div>
      <div class="ins-colunas" style="--n:${n}">${atual.map((x, k) => `<button class="ins-col" data-k="${k}" title="${SEM[x.d.getDay()]} ${x.d.getDate()} ${MESES[x.d.getMonth()]} · ${usd(x.total)}">
        <span class="ins-pilha" style="height:${(x.total / teto) * 100}%">${[...MODELOS].reverse().map(([m]) => `<i class="${m}" style="flex:${x[m]}"></i>`).join('')}</span>
        <small class="${(n - 1 - k) % passo ? 'ins-some' : ''}">${n <= 7 ? `<span class="ins-sem">${SEM[x.d.getDay()]} </span>` : ''}${x.d.getDate()}</small></button>`).join('')}</div></div>`;
    const dica = (x) => (x ? `<b>${SEM[x.d.getDay()]}, ${x.d.getDate()} ${MESES[x.d.getMonth()]}</b> · ${usd(x.total)} em ${x.exec} execuções · ${MODELOS.map(([m, nm]) => `${nm} ${num(x[m])}`).join(' · ')}`
      : `Média de <b>${usd(gasto / n)}</b> por dia. Passe o mouse (ou toque) num dia para ver os detalhes.`);
    el.querySelector('#ins-dia').innerHTML = dica(null);
    const graf = el.querySelector('#ins-graf');
    graf.onmouseover = graf.onclick = graf.onfocusin = (e) => { const c = e.target.closest('.ins-col'); if (c) el.querySelector('#ins-dia').innerHTML = dica(atual[+c.dataset.k]); };
    graf.onmouseleave = () => { el.querySelector('#ins-dia').innerHTML = dica(null); };

    // execuções por skill e rotina
    const ord = [...fx].sort((a, b) => b.runs - a.runs), maxR = ord[0].runs;
    el.querySelector('#ins-fl-n').textContent = `${execs} execuções · ${usd(gasto)}`;
    el.querySelector('#ins-fluxos').innerHTML = `<div class="ins-barras">${ord.map((f) => `
      <a class="ins-nome" href="#/${f.tipo === 'skill' ? 'skills' : f.tipo === 'rotina' ? 'rotinas' : 'atividade'}">${svg(f.tipo === 'skill' ? 'zap' : f.tipo === 'rotina' ? 'clock' : 'sparkle')}<span>${esc(f.nome)}</span></a>
      <span class="ins-barra" title="${f.runs} execuções"><i style="width:${Math.max(1.5, (f.runs / maxR) * 100)}%"></i></span>
      <span class="mono ins-n">${f.runs}</span><span class="mono suave ins-c">${usd(f.custo)}</span>`).join('')}</div>`;

    // tetos
    el.querySelector('#ins-tetos').innerHTML = TETOS.map(([nome, v, t, rota]) => {
      const usado = v ?? loja.uso.gastoSemana, tt = t ?? loja.uso.teto, p = Math.round((usado / tt) * 100), alto = p >= 80;
      return `<div><div class="ins-teto p"><a href="#/${rota}">${nome}</a><span class="mono ${alto ? 'alto' : 'suave'}" title="${p}% do teto">${usd(usado)} de ${usd(tt)}</span></div>
        <div class="barra ${alto ? 'ins-alto' : ''}" style="margin-top:4px"><i style="width:${Math.min(100, p)}%"></i></div></div>`;
    }).join('');

    // modelos (parte do gasto)
    const partes = MODELOS.map(([m, nm]) => [m, nm, soma(atual, (x) => x[m])]);
    el.querySelector('#ins-mix').innerHTML = `<div class="prop">${partes.map(([m, , v]) => `<i class="ins-bg ${m}" style="width:${(v / gasto) * 100}%"></i>`).join('')}</div>
      <div class="prop-leg">${partes.map(([m, nm, v]) => `<span><i class="ins-pt ${m}"></i> <b>${nm}</b> ${Math.round((v / gasto) * 100)}% <span class="suave">${usd(v)}</span></span>`).join('')}</div>
      <p class="p suave" style="margin-top:8px">Por número de execuções a ordem inverte: ${loja.uso.mix.map(([nm, p]) => `${nm} ${p}%`).join(', ')}.</p>`;
    el.querySelector('#ins-cache').innerHTML = `<div class="linha-flex p"><span>Leituras vindas do cache</span><span class="direita mono">${cache}%</span></div><div class="barra sucesso" style="margin-top:4px"><i style="width:${cache}%"></i></div>
      <p class="p suave" style="margin-top:8px">O contexto que se repete (CLAUDE.md, regras das áreas) consome 10% do normal quando vem do cache.</p>`;
    recs(); caras();
  }

  function horas() {
    el.querySelector('#ins-horas').innerHTML = [1, 2, 3, 4, 5, 6, 0].map((ds) => `<span class="d">${SEM[ds]}</span>${HORAS[ds].map((n, h) => `<i data-n="${n}" title="${SEM[ds]} ${String(h).padStart(2, '0')} h"></i>`).join('')}`).join('')
      + `<span class="d"></span>${Array.from({ length: 24 }, (_, h) => `<small>${h % 6 === 0 ? h : ''}</small>`).join('')}`;
  }
  function recs() {
    const ab = RECS.filter((r) => r.estado === 'aberta'), fe = RECS.filter((r) => r.estado !== 'aberta');
    el.querySelector('#ins-rec-abas').innerHTML = `<button class="${abaRec === 'aberta' ? 'on' : ''}" data-aba="aberta">${svg('pontoc')}${ab.length} abertas</button><button class="${abaRec === 'fechada' ? 'on' : ''}" data-aba="fechada">${svg('check')}${fe.length} fechadas</button>`;
    const lista = abaRec === 'aberta' ? ab : fe, eco = ab.reduce((s, r) => s + r.eco, 0);
    const NIV = { alta: ['perigo', 'economia alta'], media: ['atencao', 'economia média'], baixa: ['', 'economia baixa'] };
    el.querySelector('#ins-recs').innerHTML = (abaRec === 'aberta' && ab.length ? `<div class="ins-rec-soma p suave">Aplicando as ${ab.length}, o uso cai cerca de <b>${usd(eco)} do limite semanal</b> (${Math.round((eco / loja.uso.gastoSemana) * 100)}%). Cada uma vira uma execução: o Claude muda a configuração e você vê o que mudou.</div>` : '')
      + (lista.map((r) => `<div class="item ins-rec" data-rec="${r.id}">${svg(r.estado === 'aplicada' ? 'okc' : r.estado === 'dispensada' ? 'parc' : 'trend', 'st ' + (r.estado === 'aplicada' ? 'sucesso' : r.estado === 'dispensada' ? 'neutro' : 'atencao'))}
        <div class="corpo"><span class="tit">${esc(r.tit)}</span>
          <div class="meta"><span class="rotulo ${NIV[r.nivel][0]}">${NIV[r.nivel][1]}</span><span class="rotulo sucesso">−${usd(r.eco)} por semana</span><span>${esc(r.afeta)}</span></div>
          <p class="ins-rec-txt">${esc(r.txt)}</p>
          <div class="ins-de-para p"><code>${esc(r.de)}</code>${svg('seta')}<code>${esc(r.para)}</code></div></div>
        <div class="fim ins-rec-acoes">${r.estado === 'aberta' ? `<button class="btn p" data-rec-a="dispensar">Dispensar</button><button class="btn p pri" data-rec-a="aplicar">${svg('sparkle')}Aplicar</button>`
          : r.estado === 'aplicada' ? `<a class="rotulo sucesso" href="#/atividade/${r.exec}">aplicada · #${r.exec}</a><button class="btn p nu" data-rec-a="reabrir">Desfazer</button>` : `<span class="rotulo">dispensada</span><button class="btn p nu" data-rec-a="reabrir">Reabrir</button>`}</div></div>`).join('')
      || `<div class="vazio">${svg('okc')}<h3>${abaRec === 'aberta' ? 'Nada a recomendar' : 'Nenhuma fechada ainda'}</h3><p>${abaRec === 'aberta' ? 'O Claude revê o uso toda segunda e avisa quando achar onde economizar.' : 'As recomendações que você aplicar ou dispensar ficam aqui.'}</p></div>`);
  }
  function caras() {
    const top = [...loja.execucoes].filter((r) => r.custo > 0).sort((a, b) => b.custo - a.custo).slice(0, 5);
    el.querySelector('#ins-caras').innerHTML = top.map((r) => `<div class="item compacto">${st(r.estado)}<div class="corpo"><a class="tit" href="#/atividade/${r.id}">${esc(r.titulo)}</a>
      <div class="meta"><span>#${r.id}</span><span>${ha(r.inicio)}</span><span>${(r.tokens / 1000).toFixed(1).replace('.', ',')}K tokens</span></div></div>
      <div class="fim"><span class="some-p"><i class="bolinha ${r.modelo.toLowerCase()}"></i> ${r.modelo}</span><span class="mono" style="color:var(--fg)">${usd(r.custo)}</span></div></div>`).join('');
  }

  desenhar(); horas();
  el.addEventListener('click', (e) => {
    const p = e.target.closest('#ins-periodo button'); if (p) { periodo = p.dataset.p; desenhar(); return; }
    const aba = e.target.closest('[data-aba]'); if (aba) { abaRec = aba.dataset.aba; recs(); return; }
    const a = e.target.closest('[data-rec-a]');
    if (a) {
      const r = RECS.find((x) => x.id === a.closest('[data-rec]').dataset.rec);
      if (a.dataset.recA === 'aplicar') {
        const x = loja.criar(`Aplicar recomendação: ${r.tit}`, { modelo: 'Haiku' });
        r.estado = 'aplicada'; r.exec = x.id;
        app.toast(`O Claude está aplicando · <a href=\"#/entregas/${x.id}\">acompanhar</a>`);
      } else if (a.dataset.recA === 'dispensar') { r.estado = 'dispensada'; app.toast('Recomendação dispensada. Ela não volta por 30 dias.'); }
      else { r.estado = 'aberta'; delete r.exec; app.toast('Recomendação reaberta'); }
      recs();
    }
  });
  return loja.em('muda', caras);
}


// ------------------------------------------------------------------ com a ponte: os agregados reais (GET /api/uso), em % do plano
const MODELOS_REAIS = [['haiku', 'Haiku'], ['sonnet', 'Sonnet'], ['opus', 'Opus'], ['fable', 'Fable']];
// a Fable não tem cor própria no .ins-pt do protótipo: a da bolinha do ds.css
const COR = { fable: 'background:#4493f8' };
// o tempo que cada tarefa levaria à mão (minutos), a mesma estimativa do protótipo; o resto vale 5
const MINUTOS = Object.fromEntries(FLUXOS.map(([nome, , , , m]) => [nome, m]));
const dataCurta = (d) => { const x = new Date(`${d}T12:00:00`); return { sem: SEM[x.getDay()], dia: x.getDate(), mes: MESES[x.getMonth()] }; };
const APROX = 'A diferença do /usage antes e depois de cada execução: aproximado, porque outras sessões do Claude no mesmo período (o terminal, o claude.ai, outra execução) contam junto.';

function renderReal(el, app) {
  const { loja, svg, esc, ha, st } = app;
  let dados = null, vivo = true, pedido = 0, lendoPlano = false;
  el.innerHTML = `
    <div class="titulo-pag"><h1>Insights</h1>
      <div class="acoes"><div class="seg" id="ins-periodo" data-tour="ins.periodo"><button data-p="7">7 dias</button><button data-p="30">30 dias</button><button data-p="mes">Mês</button></div></div></div>
    <div id="ins-pulso" data-tour="ins.pulso"><div class="aviso ins-pulso">${svg('giro', 'st gira')}<div>Lendo o uso das execuções…</div></div></div>
    <div class="ins-cartoes" id="ins-cartoes" data-tour="ins.numeros"></div>
    <div class="colunas" style="margin-top:24px">
      <div class="pilha g">
        <section class="caixa" data-tour="ins.gasto"><div class="caixa-cab">${svg('bars')}Uso do plano por dia <span class="rotulo" title="${esc(APROX)}">≈ % da semana</span> <span class="ins-leg direita">${MODELOS_REAIS.map(([k, n]) => `<span><i class="ins-pt ${k}" style="${COR[k] || ''}"></i>${n}</span>`).join('')}</span></div>
          <div class="caixa-corpo"><div class="p suave ins-dica" id="ins-dia"></div><div id="ins-graf"></div></div></section>
        <section class="caixa" data-tour="ins.recs"><div class="caixa-cab">${svg('sparkle', 'ins-ic-marca')}Recomendações do Claude</div><div id="ins-recs"></div></section>
        <section class="caixa" data-tour="ins.fluxos"><div class="caixa-cab">${svg('zap')}Execuções por skill e rotina <span class="suave p direita" style="font-weight:400" id="ins-fl-n"></span></div>
          <div class="caixa-corpo" id="ins-fluxos"></div></section>
        <section class="caixa" data-tour="ins.caras"><div class="caixa-cab">${svg('coins')}Execuções que mais usaram o plano <a class="direita p" style="font-weight:400" href="#/atividade">ver toda a atividade</a></div><div id="ins-caras"></div></section>
      </div>
      <aside class="lateral">
        <section data-tour="ins.plano"><h3>Limites do plano</h3><div id="ins-plano"></div></section>
        <section data-tour="ins.semana"><h3>O que mais usou nesta semana <span class="suave p" style="font-weight:400" title="${esc(APROX)}">≈ % da semana</span></h3><div class="pilha" id="ins-semana" style="gap:10px"></div></section>
        <section data-tour="ins.tetos"><h3>${svg('shield')}Tetos <a class="direita p" style="font-weight:400" href="#/config/tetos">ajustar</a></h3><div class="pilha" id="ins-tetos" style="gap:12px"></div></section>
        <section data-tour="ins.modelos"><h3>Modelos <span class="suave p" style="font-weight:400">pelo uso do plano</span></h3><div id="ins-mix"></div></section>
        <section data-tour="ins.horas"><h3>Quando o Claude trabalha</h3><div class="ins-horas" id="ins-horas"></div>
          <p class="p suave" style="margin-top:8px">As últimas 4 semanas, por dia da semana e hora. As colunas cheias costumam ser as rotinas; o miolo do dia, os seus pedidos.</p></section>
        <section data-tour="ins.cache"><h3>Cache</h3><div id="ins-cache"></div></section>
      </aside>
    </div>`;

  const delta = (a, b, menorMelhor = true) => {
    if (a === null || a === undefined || b === null || b === undefined) return '';
    if (!b) return a ? '' : '<span class="ins-delta">igual ao período anterior</span>';
    const p = Math.round(((a - b) / b) * 100);
    if (!p) return '<span class="ins-delta">igual ao período anterior</span>';
    return `<span class="ins-delta ${(p < 0) === menorMelhor ? 'bom' : 'ruim'}">${svg('arrowup', p < 0 ? 'vira' : '')}${Math.abs(p)}% <span class="suave">vs. período anterior</span></span>`;
  };
  const pct = (v) => (v === null || v === undefined ? '—' : `${String(v).replace('.', ',')}%`);
  const aprox = (v) => (v === null || v === undefined ? '—' : `≈${numPct(v)}%`);
  const nivel = (p) => (p >= 85 ? 'perigo' : p >= 60 ? 'atencao' : 'ok');

  function plano() {
    const pl = dados?.limites || {}, motivo = pl.motivo || '';
    const janela = (nome, j) => (j?.pct === null || j?.pct === undefined
      ? `<div class="wd-pl wd-pl-sem" title="${esc(motivo || pl.explicacao || '')}"><div class="wd-pl-t"><span>${esc(nome)}</span><b>—</b></div><div class="wd-pl-b" role="meter" aria-label="${esc(nome)}: sem leitura"><i style="width:0"></i></div><small>sem leitura ainda</small></div>`
      : `<div class="wd-pl"><div class="wd-pl-t"><span>${esc(nome)}</span><b>${pct(j.pct)}</b></div><div class="wd-pl-b ${nivel(j.pct)}" role="meter" aria-valuenow="${j.pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(nome)}: ${j.pct}% usado"><i style="width:${Math.min(100, j.pct)}%"></i></div>${j.reinicia ? `<small>reinicia ${esc(reiniciaTxt(j.reinicia))}</small>` : ''}</div>`);
    const porModelo = [['Opus', pl.opus], ['Sonnet', pl.sonnet], ...(pl.modelos || []).map((m) => [m.nome, m])].filter(([, j]) => j && j.pct !== null && j.pct !== undefined);
    const quando = pl.quando ? ` · lido ${esc(ha(pl.quando))}` : '';
    el.querySelector('#ins-plano').innerHTML = `<div class="wd-plano">${janela('Sessão de 5 horas', pl.sessao) + janela('Semana · todos os modelos', pl.semana)
      + (porModelo.length ? porModelo.map(([n, j]) => janela(`Semana · ${n}`, j)).join('') : janela('Semana · Opus', pl.opus))}</div>
      <p class="p suave" style="margin-top:6px">${pl.nome ? `Plano ${esc(pl.nome)} · ` : ''}${esc(DE_ONDE)}${quando}.</p>
      ${motivo ? `<p class="p suave" id="ins-plano-motivo">${esc(motivo)}</p>` : ''}
      <button class="btn p nu" id="ins-plano-ler"${lendoPlano ? ' disabled' : ''}>${svg('giro')}${lendoPlano ? 'Lendo…' : 'Ler de novo'}</button>`;
  }

  function desenhar() {
    el.querySelectorAll('#ins-periodo button').forEach((b) => b.classList.toggle('on', b.dataset.p === periodo));
    if (!dados) return;
    const d = dados, n = d.periodo.dias.length, num = d.numeros, ant = num.anterior;
    const r = d.resumo;
    el.querySelector('#ins-pulso').innerHTML = `<div class="aviso ins-pulso">${svg('pulso', 'st feito')}<div>Em <b>${esc(d.periodo.nome)}</b>, o Claude fez <b>${r.execucoes} ${r.execucoes === 1 ? 'execução' : 'execuções'}</b> de <b>${r.fluxos} ${r.fluxos === 1 ? 'skill ou rotina' : 'skills e rotinas'}</b>, com <b>${r.falhas} ${r.falhas === 1 ? 'falha' : 'falhas'}</b>.
      Parou <b>${r.aprovacoes} ${r.aprovacoes === 1 ? 'vez' : 'vezes'}</b> para pedir o seu ok (${r.aprovadas} ${r.aprovadas === 1 ? 'aprovada' : 'aprovadas'}, ${r.recusadas} ${r.recusadas === 1 ? 'recusada' : 'recusadas'}) e alterou <b>${r.arquivos} ${r.arquivos === 1 ? 'arquivo' : 'arquivos'}</b> da <a href="#/memoria/historico">memória</a>.</div></div>`;

    const minutos = d.porFluxo.reduce((s, f) => s + f.execucoes * (MINUTOS[f.nome] ?? 5), 0);
    const cache = d.cache, semana = d.limites?.semana?.pct;
    el.querySelector('#ins-cartoes').innerHTML = [
      ['Uso do plano', aprox(num.pct), num.pct === null
        ? (num.execucoes ? 'sem medida do plano no período (as execuções não rodaram com o motor do Claude)' : 'nenhuma execução no período')
        : `da semana, somando ${num.medidas} ${num.medidas === 1 ? 'execução medida' : 'execuções medidas'}${semana !== null && semana !== undefined ? ` · a semana do plano está em ${pct(semana)}` : ''}`, delta(num.pct, ant.pct), APROX + (num.custo ? ` Custo estimado: ${dinheiro(num.custo)} (a preço de lista, não é cobrança).` : '')],
      ['Execuções', num.execucoes, `${num.execucoes ? (num.execucoes / n).toFixed(1).replace('.', ',') : '0'} por dia`, delta(num.execucoes, ant.execucoes, false), ''],
      ['Taxa de sucesso', pct(num.sucesso), num.sucesso === null ? 'nenhuma execução terminou no período' : `${num.falhas} ${num.falhas === 1 ? 'falha' : 'falhas'}`, delta(num.sucesso, ant.sucesso, false), ''],
      ['Tempo que você poupou', `${Math.floor(minutos / 60)} h ${String(minutos % 60).padStart(2, '0')}`, 'estimativa: o tempo que cada tarefa levaria à mão', '', ''],
      ['Cache', pct(cache.pct), cache.pct === null ? 'sem o dado: o Claude Code ainda não informou as leituras' : `das leituras vieram do cache (${Math.round(cache.leitura / 1000)} mil tokens)`, '', cache.pct === null ? 'O cache vem do usage do Claude Code (cache_read_input_tokens). O motor de demonstração não manda esse dado.' : ''],
    ].map(([k, v, sub, dl, tit]) => `<div class="cartao ins-cartao"${tit ? ` title="${esc(tit)}"` : ''}><span class="p suave">${k}</span><b class="ins-valor">${v}</b><span class="p suave">${sub}</span>${dl}</div>`).join('');

    // o uso do plano por dia (≈ % da semana), empilhado por modelo
    const max = Math.max(0, ...d.porDia.map((x) => x.pct || 0)), teto = max > 0 ? Math.max(1, Math.ceil(max)) : 1;
    const passo = n <= 7 ? 1 : n <= 16 ? 2 : 5;
    el.querySelector('#ins-graf').innerHTML = `<div class="ins-graf" role="img" aria-label="Uso do plano por dia em ${esc(d.periodo.nome)}, em % da semana, empilhado por modelo">
      <div class="ins-eixo"><span>${numPct(teto)}%</span><span>${numPct(teto / 2)}%</span><span>0</span></div>
      <div class="ins-colunas" style="--n:${n}">${d.porDia.map((x, k) => { const c = dataCurta(x.data); return `<button class="ins-col" data-k="${k}" title="${c.sem} ${c.dia} ${c.mes} · ${aprox(x.pct)}">
        <span class="ins-pilha" style="height:${((x.pct || 0) / teto) * 100}%">${[...MODELOS_REAIS].reverse().map(([m]) => (x.pctPorModelo?.[m] ? `<i class="${m}" style="flex:${x.pctPorModelo[m]};${COR[m] || ''}"></i>` : '')).join('')}</span>
        <small class="${(n - 1 - k) % passo ? 'ins-some' : ''}">${n <= 7 ? `<span class="ins-sem">${c.sem} </span>` : ''}${c.dia}</small></button>`; }).join('')}</div></div>`;
    const dica = (x) => { if (!x) return num.pct !== null ? `As execuções do período usaram <b>${aprox(num.pct)}</b> da semana do plano. Passe o mouse (ou toque) num dia para ver os detalhes.` : num.execucoes ? 'Sem medida do plano no período: o % de cada execução aparece quando ela roda com o motor do Claude.' : 'Nenhuma execução no período.';
      const c = dataCurta(x.data); const partes = MODELOS_REAIS.filter(([m]) => x.pctPorModelo?.[m]).map(([m, nm]) => `${nm} ${aprox(x.pctPorModelo[m])}`);
      return `<b>${c.sem}, ${c.dia} ${c.mes}</b> · ${aprox(x.pct)} da semana em ${x.execucoes} ${x.execucoes === 1 ? 'execução' : 'execuções'}${partes.length ? ' · ' + partes.join(' · ') : ''}${x.custo ? ` <span class="suave" title="estimativa a preço de lista, não é cobrança">(custo estimado ${dinheiro(x.custo)})</span>` : ''}`; };
    el.querySelector('#ins-dia').innerHTML = dica(null);
    const graf = el.querySelector('#ins-graf');
    graf.onmouseover = graf.onclick = graf.onfocusin = (e) => { const c = e.target.closest('.ins-col'); if (c) el.querySelector('#ins-dia').innerHTML = dica(d.porDia[+c.dataset.k]); };
    graf.onmouseleave = () => { el.querySelector('#ins-dia').innerHTML = dica(null); };

    // recomendações: uma execução (opcional) que lê os agregados; o resultado chega em Entregas
    el.querySelector('#ins-recs').innerHTML = `<div class="vazio">${svg('okc')}<h3>Recomendações sob pedido</h3><p>O Claude lê estes números (por skill, rotina e modelo) e sugere onde usar menos do plano. O resultado chega em Entregas; nada muda sem você.</p>
      <button class="btn pri" id="ins-rec-pedir">${svg('sparkle')}Pedir recomendações</button><p class="p suave">Para receber toda semana, crie uma rotina em <a href="#/rotinas">Rotinas</a> com este pedido.</p></div>`;

    // execuções por skill e rotina (a barra é o número de execuções; à direita, o ≈% da semana)
    const maxR = d.porFluxo[0]?.execucoes || 1;
    el.querySelector('#ins-fl-n').textContent = `${num.execucoes} ${num.execucoes === 1 ? 'execução' : 'execuções'} · ${aprox(num.pct)} da semana`;
    el.querySelector('#ins-fluxos').innerHTML = d.porFluxo.length ? `<div class="ins-barras">${d.porFluxo.map((f) => `
      <a class="ins-nome" href="#/${f.tipo === 'skill' ? `skills/${encodeURIComponent(f.nome.slice(1))}` : f.tipo === 'rotina' ? `rotinas/${encodeURIComponent(f.rotina)}` : 'atividade'}">${svg(f.tipo === 'skill' ? 'zap' : f.tipo === 'rotina' ? 'clock' : 'sparkle')}<span>${esc(f.nome)}</span></a>
      <span class="ins-barra" title="${f.execucoes} execuções"><i style="width:${Math.max(1.5, (f.execucoes / maxR) * 100)}%"></i></span>
      <span class="mono ins-n">${f.execucoes}</span><span class="mono suave ins-c" title="${esc(`${APROX}${f.custo ? ` Custo estimado: ${dinheiro(f.custo)}.` : ''}`)}">${aprox(f.pct)}</span>`).join('')}</div>`
      : '<p class="p suave">Nenhuma execução no período.</p>';

    plano();
    // o que mais usou nesta semana (a semana do plano), em ≈%
    const mu = d.maisUsou || [], maxM = mu[0]?.pct || 1;
    el.querySelector('#ins-semana').innerHTML = mu.length ? mu.map((f) => `<div><div class="ins-teto p"><span style="margin-right:auto;min-width:0;overflow:hidden;text-overflow:ellipsis">${esc(f.nome)}</span><span class="mono" title="${esc(`${f.execucoes} ${f.execucoes === 1 ? 'execução' : 'execuções'}${f.custo ? ` · custo estimado ${dinheiro(f.custo)}` : ''}`)}">${aprox(f.pct)}</span></div>
      <div class="barra" style="margin-top:4px"><i style="width:${Math.max(2, (f.pct / maxM) * 100)}%"></i></div></div>`).join('')
      : `<p class="p suave">${d.limites?.semana?.pct === null || d.limites?.semana?.pct === undefined ? 'Sem leitura do plano ainda.' : 'Nada medido nesta semana ainda.'}</p>`;

    // tetos (Configurações → Tetos), em % da semana do plano
    el.querySelector('#ins-tetos').innerHTML = d.tetos.map((t) => { const perto = (t.pct ?? 0) >= 80;
      const usado = t.usado === null ? '—' : t.aproximado ? aprox(t.usado) : pct(t.usado);
      return `<div><div class="ins-teto p"><a href="#/${esc(t.rota)}">${esc(t.nome)}</a><span class="mono ${perto ? 'alto' : 'suave'}" title="${t.usado === null ? 'sem leitura do plano ainda' : `${t.pct}% do teto`}">${usado} de ${pct(t.teto)}</span></div>
        <div class="barra ${perto ? 'ins-alto' : ''}" style="margin-top:4px"><i style="width:${Math.min(100, t.pct ?? 0)}%"></i></div></div>`; }).join('');

    // modelos: a parte de cada um no uso do plano (≈) e a mistura por número de execuções
    const total = d.porModelo.reduce((s2, m) => s2 + (m.pct || 0), 0), execs = d.porModelo.reduce((s2, m) => s2 + m.execucoes, 0);
    el.querySelector('#ins-mix').innerHTML = (total > 0 ? `<div class="prop">${d.porModelo.filter((m) => m.pct).map((m) => `<i class="ins-bg ${esc(m.modelo)}" style="width:${(m.pct / total) * 100}%;${COR[m.modelo] || ''}"></i>`).join('')}</div>
      <div class="prop-leg">${d.porModelo.filter((m) => m.pct).map((m) => `<span><i class="ins-pt ${esc(m.modelo)}" style="${COR[m.modelo] || ''}"></i> <b>${esc(m.nome)}</b> ${aprox(m.pct)}</span>`).join('')}</div>` : '<p class="p suave">Sem medida do plano no período.</p>')
      + (execs ? `<p class="p suave" style="margin-top:8px">Por número de execuções: ${d.porModelo.filter((m) => m.execucoes).map((m) => `${esc(m.nome)} ${Math.round((m.execucoes / execs) * 100)}%`).join(', ')}.</p>` : '');

    el.querySelector('#ins-cache').innerHTML = cache.pct === null
      ? '<p class="p suave" title="cache_read_input_tokens e cache_creation_input_tokens vêm do usage de cada execução">Sem o dado ainda: a parte das leituras que veio do cache aparece quando o Claude Code informa o uso (o motor de demonstração não informa).</p>'
      : `<div class="linha-flex p"><span>Leituras vindas do cache</span><span class="direita mono">${pct(cache.pct)}</span></div><div class="barra sucesso" style="margin-top:4px"><i style="width:${cache.pct}%"></i></div>
      <p class="p suave" style="margin-top:8px">${Math.round(cache.leitura / 1000)} mil tokens lidos do cache e ${Math.round(cache.criacao / 1000)} mil gravados nele. O contexto que se repete (CLAUDE.md, regras das áreas) consome 10% do normal quando vem do cache.</p>`;

    // as que mais usaram o plano
    el.querySelector('#ins-caras').innerHTML = d.maisCaras.length ? d.maisCaras.map((x) => { const u = usoDaExecucao({ pctSemana: x.pct, custo: x.custo }); return `<div class="item compacto">${st(x.estado)}<div class="corpo"><a class="tit" href="#/atividade/${encodeURIComponent(x.id)}">${esc(x.titulo)}</a>
      <div class="meta"><span>#${esc(x.id)}</span><span>${ha(x.inicio)}</span><span>${(x.tokens / 1000).toFixed(1).replace('.', ',')}K tokens</span></div></div>
      <div class="fim"><span class="some-p"><i class="bolinha ${esc(String(x.modelo).toLowerCase())}"></i> ${esc(x.modelo)}</span><span class="mono" style="color:var(--fg)" title="${esc(u.titulo)}">${u.txt}</span></div></div>`; }).join('')
      : '<div class="item compacto suave">Nenhuma execução usou o plano no período.</div>';

    const maxH = Math.max(1, ...d.horas.flat());
    el.querySelector('#ins-horas').innerHTML = [1, 2, 3, 4, 5, 6, 0].map((ds) => `<span class="d">${SEM[ds]}</span>${d.horas[ds].map((q, h) => `<i data-n="${q ? Math.max(1, Math.round((q / maxH) * 4)) : 0}" title="${SEM[ds]} ${String(h).padStart(2, '0')} h · ${q} ${q === 1 ? 'execução' : 'execuções'}"></i>`).join('')}`).join('')
      + `<span class="d"></span>${Array.from({ length: 24 }, (_, h) => `<small>${h % 6 === 0 ? h : ''}</small>`).join('')}`;
  }

  async function carregar() {
    const meu = ++pedido;
    desenhar();
    try { const d = await buscarUso(periodo); if (!vivo || meu !== pedido) return; dados = d; desenhar(); }
    catch (err) { if (!vivo) return; el.querySelector('#ins-pulso').innerHTML = `<div class="aviso atencao ins-pulso">${svg('info', 'st atencao')}<div>Não deu para ler o uso: ${esc(err.message)}</div></div>`; }
  }
  carregar();
  el.addEventListener('click', (e) => {
    const p = e.target.closest('#ins-periodo button'); if (p) { periodo = p.dataset.p; carregar(); return; }
    if (e.target.closest('#ins-plano-ler') && !lendoPlano) {
      lendoPlano = true; if (dados) plano();
      lerPlanoAgora().then(() => carregar(), (err) => app.toast(`Não deu para ler o plano: ${esc(err.message)}`, 5000, { erro: true })).finally(() => { lendoPlano = false; if (vivo && dados) plano(); });
      return;
    }
    if (e.target.closest('#ins-rec-pedir') && dados) {
      const resumo = dados.porFluxo.slice(0, 12).map((f) => `${f.nome}: ${f.execucoes} execuções, ${aprox(f.pct)} da semana`).join('; ');
      const modelos = dados.porModelo.map((m) => `${m.nome} ${aprox(m.pct)} em ${m.execucoes}`).join('; ');
      const x = loja.criar(`Rever o meu uso do plano do Claude em ${dados.periodo.nome} e recomendar onde usar menos, sem mudar nada sozinho. O uso é medido em % do limite semanal do plano (aproximado). As execuções usaram ${aprox(dados.numeros.pct)} da semana; a semana do plano está em ${pct(dados.limites?.semana?.pct)}. Por skill e rotina: ${resumo || 'nenhuma'}. Por modelo: ${modelos || 'nenhum'}. Para cada recomendação: o que muda, de quê para quê, quanto do limite semanal poupa e quem é afetado.`, { modelo: 'Haiku', tela: 'Insights' });
      app.toast(`O Claude está revendo o uso · <a href="#/entregas/${esc(String(x.id))}">acompanhar</a>`);
    }
  });
  // uma execução terminou, o plano foi lido ou um teto mudou: os números se refazem
  let espera = 0;
  const ouvir = loja.em('muda', (ev) => { if (ev.detail?.recurso !== 'uso') return; clearTimeout(espera); espera = setTimeout(carregar, 600); });
  return () => { vivo = false; clearTimeout(espera); ouvir(); };
}

function render(el, app) {
  return app.ponte?.ligada ? renderReal(el, app) : renderPrototipo(el, app);
}

const TOUR_PROTOTIPO = {
      nome: 'Insights',
      resumo: 'Quanto o Claude trabalhou, quanto do plano usou e onde dá para usar menos. Todo uso aparece em % do limite semanal do plano, nunca em dinheiro. Abra uma vez por semana, ou quando um teto estiver perto de estourar.',
      regioes: [
        { sel: '[data-tour="claude.nav"]', titulo: 'As cinco partes da aba Claude', tipo: ['A'], voce: 'Alterna entre Visão geral, Skills, Rotinas, Atividade e Insights. Também se chega aqui pelo menu do perfil, em "Uso do plano".', claude: 'Nada: é navegação.' },
        { sel: '[data-tour="ins.periodo"]', titulo: 'Período', tipo: ['A'], voce: 'Escolhe 7 dias, 30 dias ou o mês (do dia 1 até hoje). O resumo, os números, os gráficos e as contagens por skill e por modelo mudam junto. A escolha fica lembrada enquanto o app está aberto.', claude: 'Nada: é um filtro.', experimente: 'Clique em "30 dias".' },
        { sel: '[data-tour="ins.pulso"]', titulo: 'O resumo em uma frase', tipo: ['A', 'C'], voce: 'Lê o que aconteceu no período: quantas execuções, de quantas skills e rotinas, quantas falhas, quantas vezes ele parou para pedir o seu ok (aprovadas e recusadas) e quantos arquivos da memória mudou. "memória" abre o histórico da Memória.', claude: 'Cada execução, aprovação e arquivo alterado é contado aqui.' },
        { sel: '[data-tour="ins.numeros"]', titulo: 'Os números do período', tipo: ['A'], voce: 'Confere o uso do plano (em % do limite da semana), o total de execuções, a taxa de sucesso, o tempo poupado (uma estimativa) e o cache. A seta compara com o período anterior: verde quando melhorou, vermelha quando piorou.', claude: 'Nada: são contagens.', como: 'o uso vem da contagem de tokens que o Claude Code informa ao fim de cada execução' },
        { sel: '[data-tour="ins.gasto"]', titulo: 'Uso do plano por dia', tipo: ['A'], voce: 'Vê quanto do plano cada dia usou e a parte de cada modelo (Haiku, Sonnet, Opus), com o eixo em % do limite da semana. Passe o mouse, toque ou chegue com o Tab numa coluna para ver o dia em detalhe; fora dela, a linha mostra a média por dia.', claude: 'O modelo de cada execução vem de quem a disparou: o modelo do chat, no pedido avulso, ou o modelo da rotina.', experimente: 'Passe o mouse na coluna mais alta.' },
        { sel: '[data-tour="ins.recs"]', titulo: 'Recomendações do Claude', tipo: ['B', 'C'], voce: 'Lê cada sugestão de economia (o que muda, de quê para quê, quanto do limite semanal poupa por semana e quem é afetado) e decide: Aplicar ou Dispensar. As abas "abertas" e "fechadas" separam o que falta decidir do que já foi aplicado ou dispensado; nas fechadas dá para Desfazer ou Reabrir.', claude: 'Revê o próprio uso toda semana e propõe as mudanças. Ao aplicar, ele altera a rotina ou a configuração numa execução que você pode acompanhar.', como: 'aplicar vira uma execução avulsa; o número dela fica na recomendação', experimente: 'Clique em "Aplicar" na primeira.' },
        { sel: '[data-tour="ins.fluxos"]', titulo: 'Execuções por skill e rotina', tipo: ['A'], voce: 'Vê quem mais roda (a barra e o número) e quem mais usa o plano (a % à direita). Rodar muito e usar pouco é normal (triagem); o contrário merece atenção. O nome leva para Skills, Rotinas ou Atividade.', claude: 'Nada: são contagens.' },
        { sel: '[data-tour="ins.caras"]', titulo: 'Execuções que mais usaram o plano', tipo: ['A'], voce: 'Abre as 5 execuções que mais usaram o plano para entender o porquê: cada uma mostra o número, quando foi, os tokens, o modelo e a % do limite da semana. "ver toda a atividade" abre a lista completa.', claude: 'Nada: é uma lista.' },
        { sel: '[data-tour="ins.tetos"]', titulo: 'Tetos', tipo: ['A', 'C'], voce: 'Acompanha quanto de cada limite já foi usado: a semana inteira, o dia e os tetos mensais de rotinas e skills. Acima de 80% a linha fica em destaque. "ajustar" abre Configurações → Tetos; cada nome leva para onde aquele teto é definido.', claude: 'Ao bater num teto, ele para e avisa em vez de continuar consumindo o plano.', como: 'os tetos ficam em Configurações → Tetos e na definição de cada rotina' },
        { sel: '[data-tour="ins.modelos"]', titulo: 'Modelos', tipo: ['A'], voce: 'Vê a parte de cada modelo no uso do plano no período e, embaixo, a mistura por número de execuções (que costuma inverter a ordem: os modelos leves rodam mais vezes).', claude: 'Nada: são contagens.' },
        { sel: '[data-tour="ins.horas"]', titulo: 'Quando o Claude trabalha', tipo: ['A', 'C'], voce: 'Vê em que dias e horas há mais execuções: cada quadradinho é uma hora de um dia da semana, e quanto mais forte, mais execuções. Passe o mouse para ver o dia e a hora.', claude: 'As colunas cheias são as rotinas, que ele roda sozinho no horário marcado. O miolo do dia são os seus pedidos.' },
        { sel: '[data-tour="ins.cache"]', titulo: 'Cache', tipo: ['A'], voce: 'Vê que parte das leituras veio do cache. Quanto maior, menos do plano cada execução usa.', claude: 'Reaproveita o contexto que se repete (o CLAUDE.md e as regras das áreas) em vez de ler tudo de novo.', como: 'o que vem do cache consome 10% do normal' },
      ],
    };

const TOUR_REAL = {
  nome: 'Insights',
  resumo: 'Quanto o Claude trabalhou e quanto do seu plano usou, em % do limite da semana (o mesmo número do /usage), e onde dá para usar menos. As janelas do plano vêm do próprio Claude Code, lidas pela ponte sem chamar o modelo; o de cada execução é a diferença antes e depois dela, aproximado (≈).',
  regioes: [
    { sel: '[data-tour="claude.nav"]', titulo: 'As cinco partes da aba Claude', tipo: ['A'], voce: 'Alterna entre Visão geral, Skills, Rotinas, Atividade e Insights. Também se chega aqui pelo menu do perfil, em "Uso do plano".', claude: 'Nada: é navegação.' },
    { sel: '[data-tour="ins.periodo"]', titulo: 'Período', tipo: ['A'], voce: 'Escolhe 7 dias, 30 dias ou o mês (do dia 1 até hoje). O resumo, os números, o gráfico, as contagens por skill e por modelo mudam junto. A escolha fica lembrada enquanto o app está aberto.', claude: 'Nada: é um filtro.', como: '`GET /api/uso?periodo=7|30|mes`, somado por dia no seu fuso', experimente: 'Clique em "30 dias".' },
    { sel: '[data-tour="ins.pulso"]', titulo: 'O resumo em uma frase', tipo: ['A', 'C'], voce: 'Lê o que aconteceu no período: quantas execuções, de quantas skills e rotinas, quantas falhas, quantas vezes ele parou para pedir o seu ok (aprovadas e recusadas) e quantos arquivos da memória mudou. "memória" abre o histórico.', claude: 'Cada execução, aprovação e arquivo alterado é contado aqui.', como: 'as tabelas `execucoes` e `aprovacoes` do SQLite da ponte' },
    { sel: '[data-tour="ins.numeros"]', titulo: 'Os números do período', tipo: ['A'], voce: 'Confere quanto do plano as execuções usaram (≈ % da semana), as execuções, a taxa de sucesso, o tempo poupado (uma estimativa) e o cache. A seta compara com o período anterior do mesmo tamanho: verde quando melhorou, vermelha quando piorou.', claude: 'Nada: são contagens.', como: 'o % de cada execução é a diferença do /usage antes e depois dela; o custo estimado (a preço de lista, não é cobrança) fica no título' },
    { sel: '[data-tour="ins.gasto"]', titulo: 'Uso do plano por dia', tipo: ['A'], voce: 'Vê quanto do plano cada dia usou (≈ % da semana) e a parte de cada modelo (Haiku, Sonnet, Opus, Fable). Passe o mouse, toque ou chegue com o Tab numa coluna para ver o dia em detalhe; fora dela, a linha mostra o total.', claude: 'O modelo de cada execução vem de quem a disparou: o do chat, no pedido avulso, ou o da rotina (e as regras de Configurações → Modelos).', como: 'a parte de cada modelo divide o % da execução na proporção do `modelUsage` do resultado, que inclui os subagentes' },
    { sel: '[data-tour="ins.recs"]', titulo: 'Recomendações do Claude', tipo: ['B', 'C'], voce: 'Clica em "Pedir recomendações": o Claude lê estes números e sugere onde usar menos do plano. O resultado chega em Entregas, e nada muda sem você. Para receber toda semana, crie uma rotina com o mesmo pedido.', claude: 'Revê o próprio uso a partir dos agregados e propõe as mudanças (de quê para quê, quanto do limite semanal poupa, quem é afetado).', como: 'um pedido avulso no Haiku, com os agregados do período no texto' },
    { sel: '[data-tour="ins.fluxos"]', titulo: 'Execuções por skill e rotina', tipo: ['A'], voce: 'Vê quem mais roda (a barra e o número) e quanto do plano usou (≈ % da semana, à direita). Rodar muito e usar pouco é normal; o contrário merece atenção. O nome leva para a skill, a rotina ou a Atividade.', claude: 'Nada: são contagens.' },
    { sel: '[data-tour="ins.caras"]', titulo: 'Execuções que mais usaram o plano', tipo: ['A'], voce: 'Abre as 5 execuções que mais usaram o plano no período: cada uma mostra o número, quando foi, os tokens, o modelo e o ≈ % da semana. "ver toda a atividade" abre a lista.', claude: 'Nada: é uma lista.' },
    { sel: '[data-tour="ins.plano"]', titulo: 'Limites do plano', tipo: ['A'], voce: 'Vê a sessão de 5 horas, a semana e as semanas por modelo, em % do limite do seu plano, com quando cada uma reinicia: o mesmo que o /usage. Sem leitura, a caixa diz por quê; "Ler de novo" pede uma leitura agora.', claude: 'Nada: o número vem do próprio Claude Code, sem chamar o modelo.', como: 'o método de uso do Agent SDK (`POST /api/uso/ler`), lido também ao subir a ponte, a cada 5 min enquanto ele trabalha e antes e depois de cada execução; sem o método, o `rate_limit_event`' },
    { sel: '[data-tour="ins.semana"]', titulo: 'O que mais usou nesta semana', tipo: ['A'], voce: 'Vê as skills, rotinas e pedidos que mais usaram a semana do plano, somando o ≈ % de cada execução.', claude: 'Nada: são somas.', como: 'aproximado: outras sessões do Claude no mesmo período (o terminal, o claude.ai, outra execução) contam junto' },
    { sel: '[data-tour="ins.tetos"]', titulo: 'Tetos', tipo: ['A', 'C'], voce: 'Acompanha cada teto em % da semana do plano: a semana inteira, a execução que mais usou e a semana de cada rotina. Perto do teto a linha fica em destaque. "ajustar" abre Configurações → Tetos.', claude: 'Antes de cada execução, a ponte confere a última leitura: com "pausar", a que passaria do teto não começa e vira uma entrega de problema. A que começa leva o teto por execução convertido em US$ (`maxBudgetUsd`).', como: 'os tetos ficam em `.lifeos/config.json`; o aviso sai uma vez por semana, pelo sino' },
    { sel: '[data-tour="ins.modelos"]', titulo: 'Modelos', tipo: ['A'], voce: 'Vê a parte de cada modelo no uso do plano no período (≈) e, embaixo, a mistura por número de execuções (que costuma inverter a ordem: os modelos leves rodam mais vezes).', claude: 'Nada: são contagens.' },
    { sel: '[data-tour="ins.horas"]', titulo: 'Quando o Claude trabalha', tipo: ['A', 'C'], voce: 'Vê em que dias e horas há mais execuções nas últimas 4 semanas: quanto mais forte o quadradinho, mais execuções. Passe o mouse para ver o dia, a hora e quantas.', claude: 'As rotinas rodam sozinhas no horário marcado; o resto são os seus pedidos.' },
    { sel: '[data-tour="ins.cache"]', titulo: 'Cache', tipo: ['A'], voce: 'Vê que parte das leituras veio do cache. Quanto maior, menos do plano cada execução usa. Sem o dado, a caixa explica por quê.', claude: 'Reaproveita o contexto que se repete (o CLAUDE.md e as regras das áreas) em vez de ler tudo de novo.', como: '`cache_read_input_tokens` e `cache_creation_input_tokens` do `usage` de cada execução' },
  ],
};

export const paginas = [
  { classe: 'tela-cheia', rota: 'insights', area: 'insights', titulo: null, render,
    tour: ponte.ligada ? TOUR_REAL : TOUR_PROTOTIPO },
];
