// A biblioteca de blocos da tela de um app (prompt §8.9): um desenhista para cada tipo de bloco do manifesto. A ponte
// resolve a consulta de cada bloco (`ponte/src/apps/resolver.ts`) e manda os dados prontos; aqui só se desenha e se
// liga o gesto. Finanças e Treino (que eram telas próprias no protótipo) são manifestos desenhados por estes mesmos
// blocos. Bloco novo entra aqui e em `ponte/src/apps/blocos.ts`, com teste; um app nunca traz JavaScript.
//
// Todo texto que vem do cofre passa por `esc`.

const DIAS = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'];
const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MES_LONGO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

export const num = (v) => { const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
export const brl0 = (v) => (num(v) < 0 ? '−' : '') + 'R$ ' + Math.round(Math.abs(num(v))).toLocaleString('pt-BR');
export const brl = (v, sinal = false) => (sinal && num(v) > 0 ? '+' : num(v) < 0 ? '−' : '') + 'R$ ' + Math.abs(num(v)).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const horas = (h) => { const m = Math.round(num(h) * 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; };
export function fmt(v, formato, sinal = false) {
  if (v === null || v === undefined || v === '') return '—';
  switch (formato) {
    case 'reais': return brl0(v);
    case 'reais2': return brl(v, sinal);
    case 'pct': return Math.round(num(v) * 100) + '%';
    case 'horas': return horas(v);
    case 'kg': return String(v).replace('.', ',') + ' kg';
    case 'numero': return num(v).toLocaleString('pt-BR', { maximumFractionDigits: 1 });
    case 'data': return dataCurta(v);
    default: return String(v);
  }
}
export const dataCurta = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? `${+m[3]} ${MES[+m[2] - 1]}` : String(iso ?? ''); };
const diaSem = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || '')); return m ? SEM[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()] : ''; };

/** Os `{mes}` e `{semana}` dos textos do manifesto, com a data de hoje (`loja.hoje()`). */
export function textoDoDia(t, hoje) {
  if (!t) return '';
  const [a, m, d] = String(hoje).split('-').map(Number);
  const seg = new Date(Date.UTC(a, m - 1, d)); seg.setUTCDate(seg.getUTCDate() - ((seg.getUTCDay() + 6) % 7));
  const dom = new Date(seg); dom.setUTCDate(dom.getUTCDate() + 6);
  const semana = seg.getUTCMonth() === dom.getUTCMonth() ? `semana de ${seg.getUTCDate()} a ${dom.getUTCDate()} de ${MES_LONGO[dom.getUTCMonth()]}`
    : `semana de ${seg.getUTCDate()} de ${MES_LONGO[seg.getUTCMonth()]} a ${dom.getUTCDate()} de ${MES_LONGO[dom.getUTCMonth()]}`;
  return String(t).replace(/\{mes\}/g, `${MES_LONGO[m - 1]} de ${a}`).replace(/\{semana\}/g, semana);
}

/** Markdown curto e seguro: escapa tudo, depois **negrito**, `código` e parágrafos. Nada de HTML cru. */
export function md(esc, t) {
  return String(t || '').split(/\n{2,}/).map((p) => `<p>${esc(p).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\n/g, '<br>')}</p>`).join('');
}

export const tourDe = (b) => `app.${b.config.id || 'b' + b.i}`;
const tit = (b, c) => c.esc(b.config.titulo ? b.dados?.titulo || b.config.titulo : '');

/** A moldura de um bloco: na lateral, uma seção com título; na coluna, uma caixa com cabeçalho. */
function moldura(b, c, corpo, { cab = null, semCorpo = false, classe = '' } = {}) {
  const { esc } = c, t = cab ?? tit(b, c), sub = b.config.subtitulo ? `<span class="suave p direita" style="font-weight:400">${esc(b.config.subtitulo)}</span>` : '';
  if (b.onde === 'lateral') return `<section class="ap-bloco ${classe}" data-b="${b.i}" data-tour="${tourDe(b)}">${t ? `<h3>${t}</h3>` : ''}${corpo}</section>`;
  return `<section class="caixa ap-bloco ${classe}" data-b="${b.i}" data-tour="${tourDe(b)}">${t || sub ? `<div class="caixa-cab">${t}${sub}</div>` : ''}${semCorpo ? corpo : `<div class="caixa-corpo">${corpo}</div>`}</section>`;
}

// ====================================================================================================== botao-skill
function rotuloDoBotao(cfg, esc) {
  const r = String(cfg.rotulo || '');
  if (cfg.perguntar) return `<span class="some-m">${esc(r)}</span>`;
  const m = /^(Rodar )(.+)$/.exec(r);
  return m ? `<span class="some-m">${esc(m[1])}</span>${esc(m[2])}` : esc(r);
}
const botao = {
  html(b, c) {
    const cfg = b.config, { svg, esc } = c;
    const bt = `<button class="btn ${cfg.principal ? 'pri' : ''}" data-b="${b.i}" data-a="skill" ${b.onde === 'titulo' ? `data-tour="${tourDe(b)}"` : ''} title="${esc(cfg.perguntar ? 'Abre o chat com o começo da pergunta' : cfg.skill)}">${svg(cfg.icone || (cfg.perguntar ? 'sparkle' : 'zap'))}${rotuloDoBotao(cfg, esc)}</button>`;
    return b.onde === 'titulo' ? bt : moldura(b, c, `<div class="linha-flex">${bt}</div>`);
  },
  clique(alvo, b, c) {
    const cfg = b.config, { app, esc, svg } = c;
    if (cfg.perguntar) return app.abrirPaleta(textoDoDia(cfg.perguntar, c.hoje));
    if (!cfg.argumento) return pedir(c, cfg.skill, cfg.modelo);
    const a = cfg.argumento;
    const j = app.janela(`
      <div class="janela-cab">${svg(cfg.icone || 'sparkle')}${esc(a.titulo)}<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
      <div class="janela-corpo pilha">${a.texto ? `<p class="suave">${md(esc, a.texto).replace(/^<p>|<\/p>$/g, '')}</p>` : ''}
        ${a.sugestoes?.length ? `<div class="di-temas">${a.sugestoes.map((s) => `<button class="rotulo" data-sug>${esc(s)}</button>`).join('')}</div>` : ''}
        <textarea class="entrada" id="ap-arg" rows="3" placeholder="${esc(a.lugar || 'O que mudar')}"></textarea></div>
      <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="ap-arg-enviar">${svg('sparkle')}Pedir ao Claude</button></div>`);
    const txt = j.el.querySelector('#ap-arg'); txt.focus();
    j.el.addEventListener('click', (ev) => {
      const s = ev.target.closest('[data-sug]'); if (s) { txt.value = s.textContent; txt.focus(); }
      if (ev.target.closest('#ap-arg-enviar')) { const v = txt.value.trim(); if (!v) { txt.focus(); return; } j.fechar(); pedir(c, `${cfg.skill} ${v}`, cfg.modelo); }
    });
  },
};
function pedir(c, texto, modelo = 'sonnet') {
  const r = c.app.loja.criar(texto, { modelo: modelo[0].toUpperCase() + modelo.slice(1), origem: 'voce', tela: `Apps › ${c.manifesto.nome}` });
  c.app.toast('Pedido enviado ao Claude. Aviso quando estiver pronto.');
  c.app.ir('entregas/' + r.id);
}

// ====================================================================================================== importar
const importar = {
  html(b, c) {
    const { svg, esc } = c, d = b.dados || {};
    const bt = `<button class="btn p" data-b="${b.i}" data-a="importar">${svg('fileup')}Importar extrato</button><input type="file" hidden accept=".csv,.ofx,.txt,text/csv" data-b="${b.i}" data-importar>`;
    const ok = !d.atrasado && d.ultima_data;
    const titulo = !d.ultima_data ? 'Nenhum extrato importado ainda' : ok ? `Extrato em dia até ${dataCurta(d.ultima_data)}` : `O extrato não chega desde ${dataCurta(d.ultima_data)}`;
    const sub = !d.ultima_data ? 'Exporte o extrato do banco (CSV ou OFX) e importe aqui: os lançamentos entram na hora.'
      : `${d.linhas} ${d.linhas === 1 ? 'lançamento' : 'lançamentos'} de ${dataCurta(d.primeira_data)} a ${dataCurta(d.ultima_data)}, em ${esc((d.arquivos || []).map((x) => x.split('/').pop()).join(', '))}.${ok ? '' : ` Os números abaixo vão até ${dataCurta(d.ultima_data)}: importe o extrato novo do banco.`}`;
    return `<div class="aviso ${ok ? '' : 'atencao'} fi-av ap-bloco" data-b="${b.i}" data-tour="${tourDe(b)}">${svg(ok ? 'okc' : 'info', 'st ' + (ok ? 'sucesso' : 'atencao'))}<div><b>${esc(titulo)}</b><div class="p suave">${sub}</div></div><div class="acoes">${bt}</div></div>`;
  },
  clique(alvo, b, c) { c.raiz.querySelector(`[data-importar][data-b="${b.i}"]`)?.click(); },
  async mudou(input, b, c) {
    const f = input.files?.[0]; if (!f) return;
    input.value = '';
    const { importarExtrato } = await import('../clientes/apps.js');
    try {
      const r = await importarExtrato(c.manifesto.slug, f);
      c.app.toast(r.importados ? `${r.importados} ${r.importados === 1 ? 'lançamento importado' : 'lançamentos importados'}${r.repetidos ? ` (${r.repetidos} já estavam e ficaram de fora)` : ''}.` : 'Nada novo: todos os lançamentos do arquivo já estavam aqui.');
    } catch (e) { c.app.toast(`O extrato não entrou: ${c.esc(e.message)}`, 6000, { erro: true }); }
  },
};

// ====================================================================================================== cartoes-numero
function valorDoCartao(k) {
  if (k.valor === null || k.valor === undefined) return '—';
  if (k.variacao !== null && k.variacao !== undefined) return `${k.variacao < 0 ? '−' : '+'}${Math.abs(Math.round(k.variacao * 100))}%`;
  return fmt(k.valor, k.formato);
}
const cartoes = {
  html(b, c) {
    const { svg, esc } = c, ks = b.dados?.cartoes || [];
    const cor = (k) => (k.cor ? ` style="color:var(--${esc(k.cor)})"` : '');
    if (b.onde === 'lateral') {
      return ks.map((k, n) => `<section class="ap-bloco" data-b="${b.i}"${n === 0 ? ` data-tour="${tourDe(b)}"` : ''}><h3>${k.icone ? svg(k.icone) : ''}${esc(k.rotulo)}</h3>
        ${k.total ? `<div class="barra ${esc(k.cor || '')}"><i style="width:${Math.min(100, (k.pct || 0) * 100)}%"></i></div>
          <p class="p" style="margin-top:8px"><b>${esc(fmt(k.valor, k.formato))}</b> <span class="suave">de ${esc(fmt(k.total, k.formato))} · ${Math.round((k.pct || 0) * 100)}%</span></p>`
          : `<p class="fi-num"${cor(k)}>${esc(valorDoCartao(k))}</p>`}
        ${k.nota ? `<p class="p suave">${esc(k.nota)}</p>` : ''}${k.ligacao ? `<p class="p"><a href="#/${esc(k.ligacao.rota)}">${esc(k.ligacao.rotulo)}</a></p>` : ''}</section>`).join('');
    }
    return `<section class="fi-cartoes ap-bloco" data-b="${b.i}" data-tour="${tourDe(b)}">${ks.map((k) => `<div class="cartao"><span class="p suave">${esc(k.rotulo)}</span><b class="fi-num"${cor(k)}>${esc(valorDoCartao(k))}</b>
      ${k.total ? `<div class="barra"><i style="width:${Math.min(100, Math.round((k.pct || 0) * 100))}%"></i></div>` : ''}<span class="p suave">${esc(k.nota || '')}</span>${k.ligacao ? `<a class="p" href="#/${esc(k.ligacao.rota)}">${esc(k.ligacao.rotulo)}</a>` : ''}</div>`).join('')}</section>`;
  },
};

// ====================================================================================================== grafico-barras
const barras = {
  html(b, c) {
    const { esc, svg } = c, cfg = b.config, d = b.dados || {}, bs = d.barras || [], f = cfg.formato;
    if (!bs.length) return moldura(b, c, `<p class="p suave">Ainda não há dados para este gráfico.</p>`);
    if ((cfg.orientacao || 'horizontal') === 'horizontal') {
      const max = Math.max(1, ...bs.map((x) => x.de || x.valor));
      const alerta = cfg.alerta ?? 0.9;
      return moldura(b, c, `<div class="fi-cats">${bs.map((x) => {
        const p = x.de ? x.valor / x.de : x.valor / max, alto = x.de && p >= alerta;
        return `<div class="fi-cat"><span class="fi-cat-n">${esc(x.rotulo)}${alto ? ` <span class="rotulo atencao">${Math.round(p * 100)}%</span>` : ''}</span>
          <div class="barra ${alto ? 'fi-alerta' : ''}"><i style="width:${Math.min(100, p * 100)}%"></i></div>
          <span class="mono fi-cat-v">${esc(fmt(x.valor, f))}${x.de ? ` <span class="suave">de ${esc(fmt(x.de, f))}</span>` : ''}</span></div>`;
      }).join('')}</div>`, { semCorpo: false });
    }
    // vertical com meta (o sono): barras com a linha tracejada da meta e a marca embaixo
    if (d.meta !== null && d.meta !== undefined || cfg.escala) {
      const esc9 = cfg.escala || Math.max(d.meta || 0, ...bs.map((x) => x.valor)) * 1.1 || 1;
      const leg = cfg.marca ? `<div class="tr-sono-leg">${bs.map((x) => `<span title="${x.marca === true ? 'treinou' : x.marca === false ? 'descanso' : 'hoje'}">${esc(x.rotulo)}${x.marca === true ? svg('dumbbell') : '<i class="ic"></i>'}</span>`).join('')}</div>` : '';
      return moldura(b, c, `<div class="tr-sono">${d.meta ? `<span class="tr-meta" style="bottom:${(d.meta / esc9) * 100}%"><em>meta ${esc(fmt(d.meta, f))}</em></span>` : ''}
        ${bs.map((x) => `<i class="${cfg.abaixo !== undefined && x.valor < cfg.abaixo ? 'baixo' : ''}" style="height:${Math.min(100, (x.valor / esc9) * 100)}%" title="${esc(x.rotulo)}: ${esc(fmt(x.valor, f))}"></i>`).join('')}</div>${leg}
        ${d.nota ? `<p class="p suave" style="margin-top:8px">${esc(d.nota)}</p>` : ''}`);
    }
    // vertical: colunas, com a série de comparação ao lado (o mês passado)
    const max = Math.max(1, ...bs.flatMap((x) => [x.valor, x.comparar || 0]));
    const leg = cfg.legenda || [];
    const curto = (v) => (f === 'reais' || f === 'reais2' ? (Math.abs(v) >= 1000 ? (v / 1000).toFixed(1).replace('.', ',') + 'k' : String(Math.round(v))) : fmt(v, f));
    return moldura(b, c, `<div class="fi-sem">${bs.map((x) => `<div class="fi-sem-col" title="${esc(x.rotulo)}: ${esc(fmt(x.valor, f))}${x.comparar !== null ? ` · ${esc(leg[1] || 'antes')}: ${esc(fmt(x.comparar, f))}` : ''}">
        <div class="fi-sem-b">${x.comparar !== null ? `<i class="out" style="height:${(x.comparar / max) * 100}%"></i>` : ''}<i style="height:${(x.valor / max) * 100}%"></i></div><span class="mono">${esc(curto(x.valor))}</span><small>${esc(x.rotulo)}</small></div>`).join('')}</div>
      ${leg.length ? `<div class="prop-leg"><span><i class="bolinha" style="width:8px;height:8px;background:var(--marca)"></i> ${esc(leg[0])}</span>${leg[1] ? `<span><i class="bolinha" style="width:8px;height:8px;background:var(--neutro)"></i> ${esc(leg[1])}</span>` : ''}</div>` : ''}
      ${d.nota ? `<p class="p suave" style="margin-top:8px">${esc(d.nota)}</p>` : ''}`);
  },
};

// ====================================================================================================== grafico-linha
const CORES = ['feito', 'marca', 'link', 'sucesso', 'atencao'];
function svgLinha(d, W, esc) {
  const xs = d.xs || [], series = (d.series || []).filter((s) => s.valores.some((v) => v !== null));
  const todos = series.flatMap((s) => s.valores.filter((v) => v !== null));
  if (!xs.length || !todos.length) return '<p class="p suave">Ainda não há dados para este gráfico.</p>';
  const estreito = W < 480, H = estreito ? 200 : 240, E = 30, Dr = 62, T = 12, B = 26;
  let min = Math.min(...todos), max = Math.max(...todos); const folga = (max - min) * 0.15 || Math.max(1, max * 0.1); min = Math.max(0, min - folga); max += folga;
  const x = (k) => E + (xs.length === 1 ? (W - E - Dr) / 2 : (k / (xs.length - 1)) * (W - E - Dr)), y = (v) => T + (1 - (v - min) / (max - min)) * (H - T - B);
  const un = d.unidade ? ' ' + d.unidade : '', vt = (v) => String(Math.round(v * 10) / 10).replace('.', ',');
  const passo = (max - min) / 4, grade = [0, 1, 2, 3, 4].map((k) => min + passo * k).map((v) => `<line x1="${E}" x2="${W - Dr}" y1="${y(v)}" y2="${y(v)}" class="g"/><text x="${E - 8}" y="${y(v) + 4}" text-anchor="end">${Math.round(v)}</text>`).join('');
  const eixo = xs.map((s, k) => (estreito && k % 2 ? '' : `<text x="${x(k)}" y="${H - 6}" text-anchor="middle">${esc(s)}</text>`)).join('');
  const linhas = series.map((s, n) => {
    const cor = CORES[n % CORES.length], pts = s.valores.map((v, k) => (v === null ? null : [x(k), y(v), v, k])).filter(Boolean), ult = pts.at(-1);
    return `<polyline points="${pts.map(([a, b2]) => `${a.toFixed(1)},${b2.toFixed(1)}`).join(' ')}" style="stroke:var(--${cor})"/>
      ${pts.map(([a, b2, v, k]) => `<circle cx="${a.toFixed(1)}" cy="${b2.toFixed(1)}" r="${pts.at(-1)[3] === k ? 4.5 : 3}" style="fill:var(--${cor})"><title>${esc(s.nome)}: ${vt(v)}${un} · semana de ${esc(xs[k])}</title></circle>`).join('')}
      <text x="${ult[0] + 10}" y="${ult[1] + 4}" class="fim" style="fill:var(--${cor})">${vt(ult[2])}${un}</text>`;
  }).join('');
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="tr-graf" role="img" aria-label="${esc(series.map((s) => s.nome).join(', '))}">${grade}${eixo}${linhas}</svg>`;
}
const linha = {
  html(b, c) {
    const { esc } = c, d = b.dados || {}, un = d.unidade ? ' ' + d.unidade : '';
    const leg = (d.series || []).map((s, n) => { const vs = s.valores.filter((v) => v !== null), ganho = vs.length > 1 ? vs.at(-1) - vs[0] : 0;
      return `<span><i class="bolinha" style="width:8px;height:8px;background:var(--${CORES[n % CORES.length]})"></i> <b>${esc(s.nome)}</b>${vs.length > 1 ? ` <span class="suave">${ganho >= 0 ? '+' : '−'}${String(Math.abs(Math.round(ganho * 10) / 10)).replace('.', ',')}${esc(un)}</span>` : ''}</span>`; }).join('');
    return moldura(b, c, `<div class="tr-cargas" data-linha="${b.i}"></div><div class="prop-leg">${leg}</div>`);
  },
  depois(el, b, c) {
    const cx = el.querySelector(`[data-linha="${b.i}"]`); if (!cx) return null;
    let largura = 0;
    const ro = new ResizeObserver(() => { const w = Math.floor(cx.clientWidth); if (w && w !== largura) { largura = w; cx.innerHTML = svgLinha(b.dados || {}, w, c.esc); } });
    ro.observe(cx);
    return () => ro.disconnect();
  },
};

// ====================================================================================================== tabela-notas
const tabela = {
  html(b, c) {
    const { svg, esc } = c, cfg = b.config, d = b.dados || {}, est = c.estado(b);
    if ((cfg.estilo || 'tabela') === 'lista') return listaDeRegistros(b, c, est);
    const linhas = d.linhas || [], cols = d.colunas || [];
    const pasta = String(c.manifesto.pasta || '').replace(/\/$/, '');
    const val = (l, col) => { const v = l[col.campo]; return Array.isArray(v) ? v.map((x) => fmt(x, col.formato)).join(', ') : fmt(v, col.formato); };
    const cab = `${svg('pasta')}<code>${esc(cfg.titulo || pasta + '/')}</code><span class="suave p" style="font-weight:400">${linhas.length} ${linhas.length === 1 ? 'nota' : 'notas'}</span>
      <a class="direita p" href="#/memoria/${esc(pasta)}" style="font-weight:400">Abrir na Memória</a>`;
    const corpo = linhas.length ? `<div class="mem-rolagem"><table class="mem-base-t"><thead><tr><th>Nota</th>${cols.map((k) => `<th>${esc(k.rotulo)}</th>`).join('')}</tr></thead><tbody>
        ${linhas.map((l) => `<tr><td class="nome">${String(l._caminho || '').endsWith('.md') ? `<a href="#/memoria/${esc(l._caminho)}">${svg('file')}${esc(l._nome)}</a>` : esc(l._nome || '')}</td>${cols.map((k) => `<td>${esc(val(l, k))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
      : `<div class="vazio">${svg('pasta')}<h3>A pasta está pronta e vazia</h3><p>${esc(cfg.vazio || `O que você capturar sobre isso, e o que a skill ${c.manifesto.skill} trouxer, cai aqui.`)}</p></div>`;
    return `<section class="caixa ap-bloco" data-b="${b.i}" data-tour="${tourDe(b)}"><div class="caixa-cab">${cab}</div>${corpo}</section>`;
  },
};
function listaDeRegistros(b, c, est) {
  const { svg, esc } = c, cfg = b.config, d = b.dados || {}, L = cfg.lista || {}, ed = cfg.editar, pend = cfg.pendentes;
  const todos = d.linhas || [];
  const semValor = (l) => !String(l[pend?.campo] ?? '').trim();
  const nPend = pend ? todos.filter(semValor).length : 0;
  const q = (est.q || '').toLowerCase();
  const vis = todos.filter((l) => (!est.sem || semValor(l)) && (!q || [L.titulo, L.etiqueta, ...(L.meta || [])].map((k) => String(l[k] ?? '')).join(' ').toLowerCase().includes(q)));
  const primeiroSem = vis.find((l) => ed && !String(l[ed.campo] ?? '').trim());
  const lin = (l, k) => {
    const cat = String(l[ed?.campo ?? L.etiqueta] ?? '').trim(), v = L.valor ? num(l[L.valor]) : null, idL = l.id ?? l._linha;
    const sug = ed?.sugestao ? String(l[ed.sugestao] ?? '') : '', porque = ed?.porque ? String(l[ed.porque] ?? '') : '';
    return `<div class="item compacto fi-lanc"${k === 0 ? ` data-tour="${tourDe(b)}.um"` : ''}><span class="fi-dia suave">${esc(dataCurta(l[L.data]))}</span>
      <div class="corpo"><span class="tit">${esc(l[L.titulo] ?? l._nome ?? '')}</span>
        <div class="meta">${cat ? `<span class="rotulo ${l._aceito ? 'marca' : ''}">${esc(cat)}</span>` : ed ? `<span class="rotulo atencao">sem categoria</span>` : ''}${(L.meta || []).map((m) => `<span>${esc(l[m] ?? '')}</span>`).join('')}
          ${!cat && sug ? `<span class="fi-sug">${svg('sparkle')} Claude sugere <b>${esc(sug)}</b>${porque ? `: ${esc(porque)}` : ''}</span>` : ''}</div></div>
      <div class="fim">${ed && !cat ? `<span class="fi-acoes"${l === primeiroSem ? ` data-tour="${tourDe(b)}.sug"` : ''}>${sug ? `<button class="btn p" data-b="${b.i}" data-a="aceitar" data-l="${esc(idL)}">${svg('check')}Aceitar</button>` : ''}<button class="btn-ic nu" data-b="${b.i}" data-a="trocar" data-l="${esc(idL)}" title="Escolher outra categoria">${svg('chevdown')}</button></span>` : ''}
        ${v !== null ? `<span class="mono fi-val ${v > 0 ? 'entra' : ''}">${esc(fmt(v, L.formato || 'reais2', true))}</span>` : ''}</div></div>`;
  };
  const nome = cfg.titulo || 'registros', um = nome.replace(/s$/, '');
  return `<section class="caixa ap-bloco" data-b="${b.i}" data-tour="${tourDe(b)}">
    <div class="caixa-cab fi-cab"><span data-n>${vis.length} ${esc(vis.length === 1 ? um : nome)}</span>
      ${pend ? `<div class="seg direita"><button class="${est.sem ? '' : 'on'}" data-b="${b.i}" data-a="todos">Todos</button><button class="${est.sem ? 'on' : ''}" data-b="${b.i}" data-a="pendentes">${esc(pend.rotulo)} ${nPend ? `<span class="contador">${nPend}</span>` : ''}</button></div>` : ''}</div>
    ${cfg.busca ? `<div class="fi-busca"><label class="campo">${svg('search')}<input data-b="${b.i}" data-busca placeholder="Filtrar ${esc(nome)}" autocomplete="off" value="${esc(est.q || '')}"></label></div>` : ''}
    <div data-lista>${vis.map(lin).join('') || `<div class="vazio">${svg('okc')}<h3>${est.sem ? 'Tudo categorizado' : `Nenhum ${esc(um)}`}</h3><p>${est.sem ? 'O Claude usa as suas escolhas para categorizar os próximos sozinho.' : esc(cfg.vazio || 'Nada bate com esse filtro.')}</p></div>`}</div>
    ${d.rodape ? `<div class="fi-pe p suave">${esc(d.rodape)}</div>` : ''}</section>`;
}
Object.assign(tabela, {
  clique(alvo, b, c) {
    const a = alvo.dataset.a, est = c.estado(b);
    if (a === 'todos' || a === 'pendentes') { est.sem = a === 'pendentes'; return c.redesenhar(b); }
    const ed = b.config.editar; if (!ed) return;
    const l = (b.dados?.linhas || []).find((x) => String(x.id ?? x._linha) === alvo.dataset.l); if (!l) return;
    if (a === 'aceitar') return categorizar(b, c, l, String(l[ed.sugestao] ?? ''));
    if (a === 'trocar') {
      const ops = b.dados?.opcoes || ed.opcoes || [];
      const m = c.app.menu(alvo, `<h4>Categoria</h4>` + ops.map((o) => `<button data-cat="${c.esc(o)}">${c.esc(o)}</button>`).join(''));
      m?.addEventListener('click', (ev) => { const bt = ev.target.closest('[data-cat]'); if (bt) categorizar(b, c, l, bt.dataset.cat); });
    }
  },
  digitou(input, b, c) {
    c.estado(b).q = input.value.trim();
    c.redesenhar(b, { foco: true });
  },
});
// tipo A, otimista: a etiqueta muda na hora; se a ponte recusar, volta e avisa
async function categorizar(b, c, l, cat) {
  const ed = b.config.editar; if (!cat) return;
  const antes = { v: l[ed.campo], aceito: l._aceito };
  l[ed.campo] = cat; l._aceito = true; c.redesenhar(b);
  const { mudarRegistro } = await import('../clientes/apps.js');
  try {
    const r = await mudarRegistro(c.manifesto.slug, { bloco: b.i, caminho: l._caminho, ...(l.id !== undefined ? { id: String(l.id) } : { linha: l._linha }), valor: cat });
    const desc = c.esc(l[b.config.lista?.titulo] ?? '');
    c.app.toast(`<b>${desc}</b> → ${c.esc(cat)}.${r?.regra ? ` A regra ficou em <code>${c.esc(r.regra)}</code>.` : ''}`);
  } catch (e) {
    l[ed.campo] = antes.v; l._aceito = antes.aceito; c.redesenhar(b);
    c.app.toast(`A categoria não foi gravada: ${c.esc(e.message)}`, 5000, { erro: true });
  }
}

// ====================================================================================================== lista-pendencias
const ICONE_DO_ESTADO = { feito: ['okc', 'sucesso'], hoje: ['pontoc', 'atencao'], 'a-fazer': ['pontoc', 'neutro'], descanso: ['bed', 'neutro'] };
function estadoVivo(it, cfg, loja) {
  // a linha que espera uma aprovação acompanha a decisão ao vivo (aguardando → pagando → paga, ou recusada)
  let e = it._estado;
  if (it._aprovacao && e === 'aprovar') {
    const r = loja.exec(String(it._aprovacao));
    if (r && r.estado === 'rodando') e = 'pagando';
    else if (r && r.estado === 'feito') e = 'paga_ok';
    else if (r && (r.estado === 'cancelado' || r.decisao?.tipo === 'recusado')) e = 'recusada';
  }
  return e;
}
const lista = {
  html(b, c) {
    const { svg, esc, loja } = c, cfg = b.config, d = b.dados || {}, its = d.itens || [];
    if (cfg.estilo === 'semana') {
      return `<section class="tr-semana ap-bloco" data-b="${b.i}" data-tour="${tourDe(b)}">${its.length ? its.map((x) => {
        const e = x._estado || '', [ic, cls] = cfg.estados?.[e] ? [cfg.estados[e].icone, cfg.estados[e].cor || 'neutro'] : ICONE_DO_ESTADO[e] || ['pontoc', 'neutro'];
        const dia = /^\d{4}-\d{2}-\d{2}/.test(String(x.data || '')) ? `${diaSem(x.data)} <b>${+String(x.data).slice(8, 10)}</b>` : '';
        return `<div class="tr-dia ${esc(e === 'a-fazer' ? 'pendente' : e)}"><div class="tr-dia-cab"><span>${dia}</span>${svg(ic, 'st ' + cls)}</div>
          <div class="tr-dia-corpo"><b>${esc(x._titulo)}</b><div class="p suave">${esc(x._detalhe || '—')}</div></div><span class="p tr-dia-est">${esc(cfg.estados?.[e]?.texto || e)}</span></div>`;
      }).join('') : `<div class="vazio">${svg('calcheck')}<p>${esc(cfg.vazio || 'Nada aqui ainda.')}</p></div>`}</section>`;
    }
    if (cfg.marcar) {
      const n = its.filter((x) => x._marcado).length;
      const cab = `${svg(c.manifesto.icone || 'check')}${esc(d.titulo || cfg.titulo || '')} ${cfg.progresso && its.length ? `<span class="suave" style="font-weight:400">${n} de ${its.length} ${esc(typeof cfg.progresso === 'string' ? cfg.progresso : its.length === 1 ? 'item' : 'itens')}</span>
        <div class="barra direita" style="width:120px"><i style="width:${(n / its.length) * 100}%"></i></div>` : ''}`;
      const aviso = d.aviso ? `<div class="aviso marca tr-nota">${svg('sparkle', 'st')}<div><b>${esc(d.aviso.titulo)}</b><div class="p">${esc(d.aviso.texto)}</div></div></div>` : '';
      const corpo = its.length ? its.map((x) => `<label class="item compacto tr-ex ${x._marcado ? 'feito' : ''}"><input type="checkbox" data-b="${b.i}" data-marcar="${x._indice ?? ''}" data-c="${esc(x._caminho)}" ${x._marcado ? 'checked' : ''}>
          <div class="corpo"><span class="tit">${esc(x._titulo)}</span>${x._etiqueta || x._detalhe ? `<div class="meta">${x._etiqueta ? `<span class="rotulo marca">${esc(x._etiqueta)}</span>` : ''}${x._detalhe ? `<span>${esc(x._detalhe)}</span>` : ''}</div>` : ''}</div>
          <div class="fim">${(x._fim || []).map((t, k) => `<span class="mono${k ? ' tr-carga' : ''}">${esc(t)}</span>`).join('')}</div></label>`).join('')
        : `<div class="vazio">${svg('okc')}<p>${esc(cfg.vazio || 'Nada para marcar.')}</p></div>`;
      return `<section class="caixa ap-bloco" data-b="${b.i}" data-tour="${tourDe(b)}"><div class="caixa-cab tr-cab">${cab}</div>${aviso}<div>${corpo}</div></section>`;
    }
    const corpo = its.length ? `<ul class="fi-contas">${its.map((x) => {
      const e = estadoVivo(x, cfg, loja), def = cfg.estados?.[e === 'paga_ok' ? 'paga' : e] || null;
      const [ic, cls] = e === 'paga_ok' ? ['okc', 'sucesso'] : def ? [def.icone, def.cor || 'neutro'] : [cfg.icone || 'pontoc', 'neutro'];
      const det = e === 'paga_ok' ? 'paga com a sua aprovação' : e === 'pagando' && !x._estado?.startsWith('pag') ? 'aprovado: o Claude está pagando' : e === 'recusada' && x._estado === 'aprovar' ? 'você recusou: nada foi pago' : x._detalhe;
      const acao = x._aprovacao && (e === 'aprovar' || e === 'recusada') ? `<a class="btn p" href="#/aprovacoes/${esc(x._aprovacao)}">${e === 'aprovar' ? 'Revisar' : 'Ver'}</a>` : '';
      const fim = [...(x._valor !== null && x._valor !== undefined ? [fmt(x._valor, cfg.formato)] : []), ...(x._fim || [])];
      return `<li>${svg(ic, 'st ' + cls + (ic === 'giro' ? ' gira' : ''))}<div class="corpo"><b>${esc(x._titulo)}</b>${det ? `<div class="p ${e === 'aprovar' ? '' : 'suave'}"${e === 'aprovar' ? ' style="color:var(--feito)"' : ''}>${esc(det)}</div>` : ''}</div>
        <div class="fi-conta-f">${fim.map((t) => `<span class="mono">${esc(t)}</span>`).join('')}${acao}</div></li>`;
    }).join('')}</ul>` : `<p class="p suave">${esc(cfg.vazio || 'Nada aqui ainda.')}</p>`;
    return moldura(b, c, corpo, { semCorpo: b.onde !== 'lateral' });
  },
  async marcou(input, b, c) {
    const it = (b.dados?.itens || []).find((x) => String(x._indice ?? '') === input.dataset.marcar && x._caminho === input.dataset.c); if (!it) return;
    const antes = it._marcado; it._marcado = input.checked; c.redesenhar(b);
    const { mudarRegistro } = await import('../clientes/apps.js');
    try {
      const r = await mudarRegistro(c.manifesto.slug, { bloco: b.i, caminho: it._caminho, ...(it._indice !== undefined ? { indice: it._indice } : {}), valor: !!input.checked });
      if (r?.completo && b.config.ao_completar) c.app.toast(`<b>${c.esc(b.dados?.titulo || 'Tudo')}</b>: tudo marcado. Ficou anotado em <code>${c.esc(it._caminho)}</code>.`);
    } catch (e) {
      it._marcado = antes; c.redesenhar(b);
      c.app.toast(`Não deu para marcar: ${c.esc(e.message)}`, 5000, { erro: true });
    }
  },
};

// ====================================================================================================== skyline-3d
const nivel = (v) => (v <= 0.02 ? 0 : v < 0.3 ? 1 : v < 0.5 ? 2 : v < 0.7 ? 3 : 4);
const skyline = {
  html(b, c) {
    const { svg, esc } = c, d = b.dados || {}, sems = d.semanas || [], est = c.estado(b), n = sems.length;
    const heat = `<div class="heat">${sems.map((sem, s) => sem.map((v, k) => `<i data-n="${nivel(v)}" title="${v > 0.02 ? `volume ${Math.round(v * 100)}%` : 'descanso'} · ${DIAS[k]}, há ${n - 1 - s} ${n - 1 - s === 1 ? 'semana' : 'semanas'}"></i>`).join('')).join('')}</div>`;
    const modo = est.modo || 'grafico';
    return `<section class="caixa ap-bloco" data-b="${b.i}" data-tour="${tourDe(b)}">
      <div class="caixa-cab tr-cab"><span>${esc(d.titulo || b.config.titulo || '')}</span>
        <div class="seg direita"><button class="${modo === 'grafico' ? 'on' : ''}" data-b="${b.i}" data-a="grafico">Gráfico</button><button class="${modo === 'skyline' ? 'on' : ''}" data-b="${b.i}" data-a="skyline">${svg('cubo3')}Skyline 3D</button></div></div>
      <div class="caixa-corpo">
        <div data-heat ${modo === 'grafico' ? '' : 'hidden'}>${heat}
          <div class="linha-flex quebra" style="margin-top:12px"><span class="p suave">${esc(d.nota || '')}</span>
            <span class="heat-leg direita">Menos ${[0, 1, 2, 3, 4].map((k) => `<i style="background:var(--heat${k})"></i>`).join('')} Mais</span></div></div>
        <div class="cena skyline" data-sky ${modo === 'skyline' ? '' : 'hidden'}></div>
        <div class="dica-3d" data-dica hidden></div>
      </div></section>`;
  },
  clique(alvo, b, c) { const est = c.estado(b); est.modo = alvo.dataset.a; c.redesenhar(b); },
  depois(el, b, c) {
    const est = c.estado(b), cena = el.querySelector(`[data-b="${b.i}"] [data-sky]`), dica = el.querySelector(`[data-b="${b.i}"] [data-dica]`);
    if (!cena || est.modo !== 'skyline') return null;
    let vivo = true, sky = null;
    c.app.tres().then((t) => {
      if (!vivo) return;
      sky = t.skyline(cena, { semanas: b.dados?.semanas || [], aoPassar(p) {
        dica.hidden = !p;
        if (p) { dica.textContent = `${p.valor > 0.02 ? 'volume ' + Math.round(p.valor * 100) + '%' : 'descanso'} · ${DIAS[p.dia]}`; dica.style.left = cena.offsetLeft + p.x + 'px'; dica.style.top = cena.offsetTop + p.y + 'px'; }
      } });
    }).catch(() => cena.classList.add('sem-3d'));
    return () => { vivo = false; sky?.destruir(); };
  },
};

// ====================================================================================================== aneis-3d
const aneis = {
  html(b, c) {
    const { svg, esc } = c, d = b.dados || {}, an = d.aneis || [];
    const cab = `${esc(b.config.titulo || '')} <span class="rotulo direita" title="Arraste para girar">${svg('cubo3')}3D</span>`;
    return moldura(b, c, `<div class="cena tr-aneis" data-aneis title="Arraste para girar"></div>
      <ul class="tr-aneis-leg">${an.map((a) => `<li data-anel="${esc(a.id)}"><i class="bolinha" style="background:var(--${esc(a.cor)})"></i><div><b>${esc(a.nome)}</b><div class="p suave">${esc(a.txt)}</div></div><span class="mono">${Math.round(a.valor * 100)}%</span></li>`).join('')}</ul>`, { cab });
  },
  depois(el, b) {
    const cena = el.querySelector(`[data-b="${b.i}"] [data-aneis]`); if (!cena) return null;
    let vivo = true, c3 = null;
    import('../tres-vida.js').then((t) => {
      if (!vivo) return;
      c3 = t.aneis(cena, { aneis: b.dados?.aneis || [], aoPassar(id) { el.querySelectorAll(`[data-b="${b.i}"] [data-anel]`).forEach((li) => li.classList.toggle('on', li.dataset.anel === id)); } });
    }).catch(() => cena.classList.add('sem-3d'));
    return () => { vivo = false; c3?.destruir(); };
  },
};

// ====================================================================================================== texto
const texto = {
  html(b, c) {
    const { svg, esc } = c, cfg = b.config, t = b.dados?.texto ?? cfg.texto ?? '';
    if (cfg.estilo && cfg.estilo !== 'normal') return `<div class="aviso ${cfg.estilo === 'aviso' ? '' : esc(cfg.estilo)} ap-bloco" data-b="${b.i}" data-tour="${tourDe(b)}">${svg(cfg.icone || 'sparkle', 'st')}<div>${cfg.titulo ? `<b>${esc(cfg.titulo)}</b>` : ''}<div class="p">${md(esc, t)}</div></div></div>`;
    return moldura(b, c, `<div class="ap-texto">${md(esc, t)}</div>`);
  },
};

export const DESENHISTAS = {
  'botao-skill': botao, importar, 'cartoes-numero': cartoes, 'grafico-barras': barras, 'grafico-linha': linha,
  'tabela-notas': tabela, 'lista-pendencias': lista, 'skyline-3d': skyline, 'aneis-3d': aneis, texto,
};

/** O que cada tipo de bloco faz, para o tour de um app que não escreveu a `ajuda` do bloco. */
export const AJUDA_PADRAO = {
  'botao-skill': (b) => ({ titulo: b.config.rotulo, tipo: ['B'], voce: b.config.perguntar ? 'Clica para abrir o chat flutuante já com o começo da pergunta.' : `Clica para pedir ao Claude que rode ${b.config.skill} agora. Um aviso confirma o pedido e você vai para a entrega dele.`, claude: 'Roda a skill e o resultado chega em Entregas.' }),
  importar: () => ({ titulo: 'Importar', tipo: ['A'], voce: 'Importa o arquivo do banco (CSV ou OFX): os registros novos entram na pasta do app, sem repetir os que já estavam.', claude: 'Nada na importação: ela é sua.' }),
  'cartoes-numero': () => ({ titulo: 'Os números', tipo: ['C'], voce: 'Lê os números do momento, somados das notas da pasta do app.', claude: 'Mantém as notas em dia; os números vêm delas.' }),
  'grafico-barras': (b) => ({ titulo: b.config.titulo || 'Gráfico de barras', tipo: ['A'], voce: 'Compara os valores; pare o mouse numa barra para ver o número.', claude: 'Nada: é um desenho das notas.' }),
  'grafico-linha': (b) => ({ titulo: b.config.titulo || 'Gráfico de linha', tipo: ['A'], voce: 'Acompanha a evolução; pare o mouse num ponto para ver o valor.', claude: 'Nada: é um desenho das notas.' }),
  'tabela-notas': (b) => ({ titulo: b.config.titulo || 'As notas do app', tipo: ['A', 'C'], voce: 'Vê as notas da pasta do app numa tabela; clique no nome de uma nota para abri-la na Memória. "Abrir na Memória" abre a pasta inteira.', claude: 'Escreve aqui o que a skill do app traz. É o dado: existe mesmo sem a tela.' }),
  'lista-pendencias': (b) => ({ titulo: b.config.titulo?.replace(/\{[^}]+\}/g, '').replace(/[·\s]+$/, '') || 'A lista', tipo: b.config.marcar ? ['A', 'C'] : ['C'], voce: b.config.marcar ? 'Marca cada item conforme faz: clique em qualquer ponto da linha.' : 'Vê cada item com o estado e o valor.', claude: 'Mantém a lista em dia pela skill do app.' }),
  'skyline-3d': () => ({ titulo: 'O ano', tipo: ['A'], voce: 'Vê um quadradinho por dia, das últimas semanas; "Skyline 3D" mostra o mesmo em 3D: arraste para girar.', claude: 'Nada: é um desenho das notas.' }),
  'aneis-3d': (b) => ({ titulo: b.config.titulo || 'Os anéis', tipo: ['C'], voce: 'Vê os anéis em 3D (arraste para girar) e a legenda com a porcentagem de cada um.', claude: 'Calcula os números nas notas da pasta.' }),
  texto: (b) => ({ titulo: b.config.titulo || 'Texto', tipo: ['C'], voce: 'Lê o texto do app.', claude: 'Escreve o texto quando a skill roda.' }),
};

// Os blocos são desenhados pela tela de um app (apps-novos.js): este módulo não tem rota própria.
export const paginas = [];
