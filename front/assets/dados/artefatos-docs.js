// Os documentos dos artefatos: cada função devolve um HTML completo e autossuficiente (CSS e JS embutidos, nenhum pedido
// para fora), para rodar num <iframe sandbox="allow-scripts" srcdoc>. Os dados são lidos das notas na hora (vivo); o
// artefato em "retrato" mostra a data em que congelou. `publico` é a versão que sai do LifeOS, depois da revisão de
// privacidade: sem caminhos de notas e sem os detalhes marcados em cada artefato.
// Os gráficos seguem as regras da casa: marcas finas, grade discreta, legenda com 2+ séries, rótulos seletivos, dica ao
// passar o mouse e a vista em tabela.
import { arquivo, conteudo } from './memoria.js';
import { loja } from '../loja.js';

export const DOCS_IDS = ['apartamentos', 'gastos-novembro', 'guardar-lisboa', 'lisboa-roteiro', 'humor-treino', 'habitos-3d', 'preco-passagem', 'proposta-atlas'];

// ------------------------------------------------------------------ ajudantes
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const json = (o) => JSON.stringify(o).replace(/</g, '\\u003c');
const brl = (n, cent = false) => 'R$ ' + Number(n).toLocaleString('pt-BR', { minimumFractionDigits: cent ? 2 : 0, maximumFractionDigits: cent ? 2 : 0 });
const dinheiro = (s) => { const m = /R\$\s*([\d.]+(?:,\d+)?)/.exec(s || ''); return m ? +m[1].replace(/\./g, '').replace(',', '.') : null; };
const prop = (c, k) => arquivo(c)?.props?.find((p) => p.k === k)?.v;
const texto = (c) => { const a = arquivo(c); try { return a ? conteudo(a) : ''; } catch { return a?.txt || ''; } };
const tabelaMd = (txt) => { const ls = txt.split('\n').filter((l) => l.trim().startsWith('|')); if (ls.length < 2) return [];
  const cel = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((x) => x.trim());
  return ls.filter((l, k) => !(k === 1 && /^[\s|:-]+$/.test(l))).map(cel); };
const csv = (txt) => { const ls = txt.trim().split('\n').filter(Boolean); if (ls.length < 2) return []; const h = ls[0].split(',');
  return ls.slice(1).map((l) => Object.fromEntries(l.split(',').map((v, k) => [h[k], v]))); };
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_L = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const dia = (iso) => { const [a, m, d] = iso.split('-').map(Number); return new Date(a, m - 1, d); };
const dm = (iso) => { const d = dia(iso); return `${d.getDate()} ${MESES[d.getMonth()]}`; };
const horas = (s) => { const m = /(\d+)\s*h\s*(\d+)?/.exec(String(s || '')); return m ? +m[1] + (+m[2] || 0) / 60 : null; };
const virg = (n, c = 1) => Number(n).toLocaleString('pt-BR', { minimumFractionDigits: c, maximumFractionDigits: c });

// ícones (traço simples, herdam a cor do texto)
const ic = (d, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  pagina: ic('<rect x="3" y="2" width="10" height="12" rx="1.5"/><path d="M5.5 5.5h5M5.5 8h5M5.5 10.5h3"/>'),
  grafico: ic('<path d="M2.5 13.5h11M4.5 11V8M8 11V4.5M11.5 11V6.5"/>'),
  calc: ic('<rect x="3" y="2" width="10" height="12" rx="1.5"/><path d="M5.5 5h5M5.5 8.5h.01M8 8.5h.01M10.5 8.5h.01M5.5 11h.01M8 11h.01M10.5 11h.01" stroke-width="2"/>'),
  linha: ic('<path d="M2 8h12"/><circle cx="4" cy="8" r="1.6"/><circle cx="9" cy="8" r="1.6"/><circle cx="13" cy="8" r="1.2"/>'),
  cubo: ic('<path d="M8 1.8 13.5 5v6L8 14.2 2.5 11V5Z"/><path d="M2.5 5 8 8.2 13.5 5M8 8.2v6"/>'),
  ok: ic('<circle cx="8" cy="8" r="6"/><path d="m5.5 8.2 1.8 1.8 3.3-3.6"/>'),
  alerta: ic('<path d="M8 2.2 14.2 13H1.8Z"/><path d="M8 6.4v3M8 11.2h.01"/>'),
  cheio: ic('<circle cx="8" cy="8" r="6"/><path d="M8 4.8v3.6M8 10.8h.01"/>'),
  check: ic('<path d="m3.5 8.4 3 3 6-6.4"/>'),
  cadeado: ic('<rect x="3.5" y="7" width="9" height="6.5" rx="1.2"/><path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7"/>'),
  aviao: ic('<path d="M2 9.5 14 4l-3.2 9.3-2.6-3.1L5 12.2V9.3Z"/>'),
  casa: ic('<path d="M2.5 7.2 8 2.5l5.5 4.7V13.5h-11Z"/><path d="M6.5 13.5V9.5h3v4"/>'),
  pessoa: ic('<circle cx="8" cy="5.5" r="2.6"/><path d="M3 13.8c.6-2.6 2.6-4 5-4s4.4 1.4 5 4"/>'),
};

// ------------------------------------------------------------------ a casca de todo documento
const CSS = `
html[data-tema=escuro]{--bg:#0d1117;--bg-sutil:#151b23;--bg-sobre:#1c232c;--borda:#3d444d;--borda-sutil:#2a313c;--fg:#f0f6fc;--fg-suave:#9198a1;--fg-fraco:#6e7681;
  --marca:#ff6a2b;--marca-sutil:rgba(255,106,43,.13);--link:#4493f8;--sucesso:#3fb950;--atencao:#d29922;--perigo:#f85149;
  --s1:#3987e5;--s2:#d95926;--s3:#199e70;--s4:#c98500;--grade:#262c35;--trilho:#21262d;--sombra:0 8px 24px rgba(1,4,9,.7);
  --q1:#104281;--q2:#184f95;--q3:#2a78d6;--q4:#5598e7;--q5:#86b6ef;--q6:#b7d3f6;--q0:#21262d;color-scheme:dark}
html[data-tema=claro]{--bg:#ffffff;--bg-sutil:#f6f8fa;--bg-sobre:#ffffff;--borda:#d1d9e0;--borda-sutil:#e4e9ee;--fg:#1f2328;--fg-suave:#59636e;--fg-fraco:#818b98;
  --marca:#d4500f;--marca-sutil:#fff1e8;--link:#0969da;--sucesso:#1a7f37;--atencao:#9a6700;--perigo:#d1242f;
  --s1:#2a78d6;--s2:#eb6834;--s3:#1baf7a;--s4:#eda100;--grade:#eaeef2;--trilho:#eef1f4;--sombra:0 8px 24px rgba(140,149,159,.25);
  --q1:#cde2fb;--q2:#9ec5f4;--q3:#6da7ec;--q4:#3987e5;--q5:#256abf;--q6:#184f95;--q0:#eef1f4;color-scheme:light}
*{box-sizing:border-box;margin:0}
html,body{background:var(--bg);color:var(--fg)}
body{font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",Helvetica,Arial,sans-serif;padding:28px 32px 20px;max-width:1000px;margin:0 auto;-webkit-font-smoothing:antialiased}
.ic{width:16px;height:16px;flex:none;vertical-align:-3px}
code,.mono{font-family:ui-monospace,SFMono-Regular,"SF Mono",Menlo,Consolas,"Liberation Mono",monospace;font-size:12px}
.cab{margin-bottom:22px}
.tipo{display:inline-flex;align-items:center;gap:6px;color:var(--fg-suave);font-size:12px;margin-bottom:6px}
h1{font-size:28px;line-height:1.2;font-weight:600;letter-spacing:-.01em}
h2{font-size:16px;font-weight:600}
h3{font-size:14px;font-weight:600}
.sub{color:var(--fg-suave);margin-top:6px;max-width:64ch}
.suave{color:var(--fg-suave)} .fraco{color:var(--fg-fraco)}
.caixa{border:1px solid var(--borda);border-radius:6px;background:var(--bg)}
.chip{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--borda);border-radius:99px;padding:1px 9px;font-size:12px;color:var(--fg-suave);white-space:nowrap}
.chip.marca{border-color:var(--marca);color:var(--fg);background:var(--marca-sutil)}
.chip .pt{width:7px;height:7px;border-radius:50%;background:var(--sucesso)}
.chip.retrato .pt{background:var(--fg-fraco)}
.pe{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;margin-top:28px;padding-top:12px;border-top:1px solid var(--borda-sutil);font-size:12px;color:var(--fg-fraco)}
.pe .fontes{display:flex;flex-wrap:wrap;gap:4px 10px;align-items:center}
.pe code{color:var(--fg-fraco)}
.stats{display:flex;flex-wrap:wrap;gap:12px;margin-bottom:22px}
.stat{flex:1 1 150px;border:1px solid var(--borda);border-radius:6px;padding:12px 14px;min-width:0}
.stat .r{font-size:12px;color:var(--fg-suave);display:flex;align-items:center;gap:6px}
.stat .v{font-size:22px;font-weight:600;margin-top:2px;white-space:nowrap}
.stat .d{font-size:12px;color:var(--fg-suave);margin-top:2px}
.heroi{font-size:52px;font-weight:600;line-height:1.05;letter-spacing:-.02em}
.estado{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:500;white-space:nowrap}
.estado.bom{color:var(--sucesso)} .estado.atencao{color:var(--atencao)} .estado.mal{color:var(--perigo)}
.vis{margin-bottom:24px}
.vis-cab{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px}
.vis-cab h2{margin-right:auto}
.seg{display:inline-flex;border:1px solid var(--borda);border-radius:6px;overflow:hidden}
.seg button{font:inherit;font-size:12px;background:none;color:var(--fg-suave);border:0;padding:3px 10px;cursor:pointer}
.seg button+button{border-left:1px solid var(--borda)}
.seg button.on{background:var(--bg-sutil);color:var(--fg);font-weight:600}
.vis.tab .vis-graf{display:none} .vis:not(.tab) .vis-tab{display:none}
.legenda{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:12px;color:var(--fg-suave);margin-bottom:10px}
.legenda span{display:inline-flex;align-items:center;gap:6px}
.sw{width:10px;height:10px;border-radius:2px;display:inline-block}
.sw.pt{border-radius:50%}
.sw.risco{width:2px;height:12px;border-radius:0;background:var(--fg-suave)}
.sw.traco{width:14px;height:2px;border-radius:1px}
table.t{width:100%;border-collapse:collapse;font-size:13px}
.t th,.t td{text-align:left;padding:7px 10px;border-bottom:1px solid var(--borda-sutil);vertical-align:top}
.t th{font-size:12px;font-weight:600;color:var(--fg-suave)}
.t td.n,.t th.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.rolar{overflow-x:auto;border:1px solid var(--borda);border-radius:6px}
.rolar .t tr:last-child td{border-bottom:0}
#tip{position:fixed;z-index:9;pointer-events:none;background:var(--bg-sobre);border:1px solid var(--borda);border-radius:6px;box-shadow:var(--sombra);padding:7px 10px;font-size:12px;line-height:1.45;max-width:240px;color:var(--fg-suave)}
#tip b{color:var(--fg);font-weight:600}
#tip .k{display:inline-block;width:12px;height:2px;border-radius:1px;vertical-align:middle;margin-right:6px}
svg.g text{fill:var(--fg-suave);font-size:11px;font-family:inherit}
svg.g .grade{stroke:var(--grade);stroke-width:1}
svg.g .base{stroke:var(--borda);stroke-width:1}
svg.g text.forte{fill:var(--fg);font-weight:600}
@media (max-width:560px){body{padding:18px 16px 16px} h1{font-size:23px} .heroi{font-size:44px} .stat .v{font-size:19px}}
`;

// o tempo de execução comum: tema ao vivo, dicas, troca gráfico ⇄ tabela, links que não saem do documento
function rt() {
  addEventListener('message', (e) => { const t = e.data && e.data.tema; if (t === 'claro' || t === 'escuro') { document.documentElement.dataset.tema = t; dispatchEvent(new Event('tema')); } });
  const tip = document.getElementById('tip');
  window.mostrarTip = (x, y, html) => { tip.innerHTML = html; tip.hidden = false; const w = tip.offsetWidth, h = tip.offsetHeight;
    let l = x + 14, t = y - h - 12; if (l + w > innerWidth - 8) l = x - w - 14; if (t < 8) t = y + 18; tip.style.left = Math.max(8, l) + 'px'; tip.style.top = Math.min(innerHeight - h - 8, t) + 'px'; };
  window.esconderTip = () => { tip.hidden = true; };
  const sob = (e) => { const a = e.target.closest && e.target.closest('[data-tip]'); if (a && !window.arrastando) mostrarTip(e.clientX, e.clientY, a.getAttribute('data-tip')); else if (!(e.target.closest && e.target.closest('[data-cruz]'))) esconderTip(); };
  document.addEventListener('pointermove', sob);
  document.addEventListener('pointerover', sob);
  document.documentElement.addEventListener('pointerleave', () => esconderTip());
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-vista]');
    if (b) { const v = b.closest('.vis'); v.classList.toggle('tab', b.dataset.vista === 'tab');
      v.querySelectorAll('[data-vista]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', String(x === b)); }); dispatchEvent(new Event('resize')); }
    const a = e.target.closest('a[href^="#"]'); if (a) e.preventDefault();
  });
  window.brl = (n, c) => 'R$ ' + Number(n).toLocaleString('pt-BR', { minimumFractionDigits: c ? 2 : 0, maximumFractionDigits: c ? 2 : 0 });
  window.cor = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  window.escH = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  window.svgEl = (w, h, inner) => `<svg class="g" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img">${inner}</svg>`;
}
const roda = (fn, ...args) => `<script>(${fn.toString()})(${args.map(json).join(',')});</script>`;

function casca({ titulo, tipo, icone, sub = '', corpo, tema, publico, fontes = [], retratoDe = null, extraCss = '', scripts = '', chips = '' }) {
  const t = tema === 'claro' ? 'claro' : 'escuro';
  const estado = retratoDe ? `<span class="chip retrato"><i class="pt"></i>retrato de ${esc(retratoDe)} · não muda mais</span>` : `<span class="chip"><i class="pt"></i>vivo · lido das notas agora</span>`;
  const pe = publico ? `${estado}<span>feito no LifeOS</span>`
    : `${estado}${fontes.length ? `<span class="fontes">de ${fontes.map((f) => `<code>${esc(f)}</code>`).join('')}</span>` : ''}`;
  return `<!doctype html><html lang="pt-BR" data-tema="${t}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(titulo)}</title>
<style>${CSS}${extraCss}</style></head><body>
<header class="cab"><div class="tipo">${icone || ''}<span>${esc(tipo)}</span>${chips}</div><h1>${esc(titulo)}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</header>
<main>${corpo}</main>
<footer class="pe">${pe}</footer>
<div id="tip" hidden></div>
${roda(rt)}${scripts}
</body></html>`;
}
const vis = (titulo, graf, tab, extra = '') => `<section class="vis"><div class="vis-cab"><h2>${titulo}</h2>${extra}<div class="seg" role="group" aria-label="Ver como"><button class="on" data-vista="graf" aria-pressed="true">Gráfico</button><button data-vista="tab" aria-pressed="false">Tabela</button></div></div>
  <div class="vis-graf">${graf}</div><div class="vis-tab"><div class="rolar">${tab}</div></div></section>`;
const tabela = (cab, linhas, num = []) => `<table class="t"><thead><tr>${cab.map((c, k) => `<th class="${num.includes(k) ? 'n' : ''}">${esc(c)}</th>`).join('')}</tr></thead>
  <tbody>${linhas.map((l) => `<tr>${l.map((c, k) => `<td class="${num.includes(k) ? 'n' : ''}">${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;

// ====================================================================================================== 1. apartamentos
const APTOS = [
  { bairro: 'Pinheiros', end: 'Ed. Aurora, apto 62 · onde moramos', endPub: 'onde moramos hoje', aluguel: 3800, cond: 742, m2: 68, vaga: '1 vaga', metro: '8 min a pé do metrô Fradique Coutinho', min: 8, obs: 'renovar com reajuste de 4,1%, sem mudança', ana: 5, escolhido: true },
  { bairro: 'Vila Madalena', end: 'Vila Madalena', endPub: 'Vila Madalena', aluguel: 3500, cond: 820, m2: 74, vaga: 'sem vaga', metro: '15 min do metrô', min: 15, obs: 'barulho de bar à noite', ana: 3 },
  { bairro: 'Perdizes', end: 'Perdizes', endPub: 'Perdizes', aluguel: 3200, cond: 610, m2: 62, vaga: '1 vaga', metro: '22 min de ônibus', min: 22, obs: 'sem varanda', ana: 4 },
];
const TETO_MORADIA = 4600;
function apartamentos({ tema, versao, publico, retratoDe }) {
  const v = versao || 3, comAna = v >= 2, marca = v >= 3;
  const total = (a) => a.aluguel + a.cond;
  const melhor = (f, maior = false) => { const vs = APTOS.map(f); const alvo = maior ? Math.max(...vs) : Math.min(...vs); return (a) => f(a) === alvo; };
  const mTotal = melhor(total), mM2 = melhor((a) => a.m2, true), mPorM2 = melhor((a) => total(a) / a.m2), mMin = melhor((a) => a.min), mAna = melhor((a) => a.ana, true);
  const b = (ok, s) => (ok ? `<b>${s}</b>` : s);
  const cartoes = APTOS.map((a) => {
    const t = total(a), pa = (a.aluguel / TETO_MORADIA) * 100, pc = (a.cond / TETO_MORADIA) * 100, folga = TETO_MORADIA - t;
    return `<article class="apto ${marca && a.escolhido ? 'esc' : ''}">
      ${marca && a.escolhido ? `<span class="chip marca selo">${I.check}Ficamos</span>` : ''}
      <h2>${esc(a.bairro)}</h2><p class="suave end">${esc(publico ? a.endPub : a.end)}</p>
      <p class="preco"><span>${brl(t)}</span><small class="suave">/mês</small></p>
      <div class="custo" role="img" aria-label="${esc(`Aluguel ${brl(a.aluguel)} e condomínio ${brl(a.cond)}: ${Math.round((t / TETO_MORADIA) * 100)}% do teto de ${brl(TETO_MORADIA)}`)}">
        <i class="a" style="width:${pa}%" data-tip="${esc(`<b>${brl(a.aluguel)}</b> aluguel<br>${Math.round(pa)}% do teto`)}"></i><i class="c" style="width:${pc}%" data-tip="${esc(`<b>${brl(a.cond)}</b> condomínio<br>${Math.round(pc)}% do teto`)}"></i></div>
      <p class="folga suave">${folga >= 0 ? `${brl(folga)} abaixo do teto` : `${brl(-folga)} acima do teto`}</p>
      <dl><div><dt>Área</dt><dd>${a.m2} m²</dd></div><div><dt>Vaga</dt><dd>${esc(a.vaga)}</dd></div><div><dt>Metrô</dt><dd>${esc(a.metro)}</dd></div><div><dt>Observação</dt><dd>${esc(a.obs)}</dd></div>
        ${comAna ? `<div><dt>Nota da Ana</dt><dd>${a.ana} de 5</dd></div>` : ''}</dl>
      ${marca && a.escolhido ? `<p class="suave contrato">Renovação com a Imobiliária Lar, de janeiro a dezembro de 2027.</p>` : ''}
    </article>`;
  }).join('');
  const linhas = [
    ['Aluguel', ...APTOS.map((a) => brl(a.aluguel))], ['Condomínio', ...APTOS.map((a) => brl(a.cond))], ['Total por mês', ...APTOS.map((a) => b(mTotal(a), brl(total(a))))],
    ['Área', ...APTOS.map((a) => b(mM2(a), a.m2 + ' m²'))], ['Custo por m²', ...APTOS.map((a) => b(mPorM2(a), brl(total(a) / a.m2)))], ['Vaga', ...APTOS.map((a) => esc(a.vaga))],
    ['Até o metrô', ...APTOS.map((a) => b(mMin(a), `${a.min} min`))], ['Observação', ...APTOS.map((a) => esc(a.obs))], ...(comAna ? [['Nota da Ana', ...APTOS.map((a) => b(mAna(a), `${a.ana} de 5`))]] : []),
  ];
  const corpo = `
    <div class="legenda"><span><i class="sw" style="background:var(--s1)"></i>aluguel</span><span><i class="sw" style="background:var(--s2)"></i>condomínio</span><span><i class="sw" style="background:var(--trilho);outline:1px solid var(--borda)"></i>até o teto de ${brl(TETO_MORADIA)}</span></div>
    <div class="aptos">${cartoes}</div>
    <section class="comp"><h2>Lado a lado</h2><p class="suave" style="margin:2px 0 10px">Em negrito, o melhor de cada linha.</p>
      <div class="rolar">${tabela(['', ...APTOS.map((a) => a.bairro)], linhas)}</div></section>`;
  const css = `.aptos{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:14px;margin-bottom:26px}
    .apto{position:relative;border:1px solid var(--borda);border-radius:6px;padding:16px 16px 14px;min-width:0}
    .apto.esc{border-color:var(--marca);box-shadow:0 0 0 1px var(--marca) inset}
    .selo{position:absolute;top:12px;right:12px}
    .end{font-size:12px;margin-top:1px}
    .preco{margin:12px 0 8px;display:flex;align-items:baseline;gap:4px}.preco span{font-size:26px;font-weight:600;letter-spacing:-.01em}
    .custo{display:flex;gap:2px;height:8px;border-radius:99px;background:var(--trilho);overflow:hidden}
    .custo i{display:block;height:100%}.custo .a{background:var(--s1)}.custo .c{background:var(--s2)}
    .folga{font-size:12px;margin:6px 0 12px}
    dl{display:grid;gap:7px;border-top:1px solid var(--borda-sutil);padding-top:11px}
    dl div{display:grid;grid-template-columns:86px 1fr;gap:8px;font-size:13px}dt{color:var(--fg-suave)}dd{margin:0}
    .contrato{font-size:12px;margin-top:10px}
    .comp .t td:first-child{color:var(--fg-suave);white-space:nowrap}
    @media (max-width:720px){.aptos{grid-template-columns:1fr}}`;
  return casca({ titulo: 'Comparar apartamentos', tipo: 'Página', icone: I.casa, sub: `Ficar no Ed. Aurora ou mudar? O apartamento de hoje e os dois que visitamos, lado a lado, contra o teto de moradia de ${brl(TETO_MORADIA)} por mês.`,
    corpo, tema, publico, retratoDe, fontes: ['casa/apartamentos.md', 'financas/contas-fixas.md'], extraCss: css });
}

// ====================================================================================================== 2. gastos de novembro
function lerGastos(c) {
  const ls = tabelaMd(texto(c)); if (ls.length < 2) return [];
  return ls.slice(1).map((l) => ({ cat: l[0], gasto: dinheiro(l[1]), meta: dinheiro(l[2]), sit: (l[3] || '').trim() })).filter((x) => x.gasto !== null);
}
const SEM_NOV = [
  { cat: 'Moradia', gasto: 2942, meta: 3000, sit: 'ok' }, { cat: 'Mercado', gasto: 1186.4, meta: 1200, sit: 'no limite' }, { cat: 'Transporte', gasto: 412.9, meta: 500, sit: 'ok' },
  { cat: 'Saúde', gasto: 380, meta: 400, sit: 'ok' }, { cat: 'Lazer', gasto: 655.2, meta: 500, sit: 'acima' }, { cat: 'Assinaturas', gasto: 214.7, meta: 220, sit: 'ok' }];
function situacao(x) {
  const s = (x.sit || '').toLowerCase(), r = x.meta ? x.gasto / x.meta : 0;
  if (s.startsWith('acima') || (!s && r > 1)) return ['mal', I.alerta, 'acima da meta'];
  if (s.startsWith('no limite') || (!s && r >= 0.95)) return ['atencao', I.cheio, 'no limite'];
  return ['bom', I.ok, 'dentro da meta'];
}
function gastosNovembro({ tema, versao, publico, retratoDe }) {
  const v = versao || 2, comMeta = v >= 2;
  const nov = lerGastos('financas/2026-11.md'), rows = nov.length ? nov : SEM_NOV, out = lerGastos('financas/2026-10.md');
  const total = rows.reduce((s, x) => s + x.gasto, 0), orc = +prop('financas/2026-11.md', 'orcamento') || 9200;
  const escala = Math.max(...rows.map((x) => Math.max(x.gasto, comMeta ? x.meta || 0 : 0))) * 1.06;
  const passo = escala > 2500 ? 1000 : 500, ticks = []; for (let t = 0; t <= escala; t += passo) ticks.push(t);
  const acima = rows.filter((x) => situacao(x)[0] === 'mal'), dentro = rows.filter((x) => situacao(x)[0] !== 'mal').length;
  const linhas = rows.map((x) => { const [cls, ico, nome] = situacao(x), pct = (x.gasto / escala) * 100, r = x.meta ? Math.round((x.gasto / x.meta) * 100) : null;
    return `<div class="lin"><span class="cat">${esc(x.cat)}</span>
      <div class="pista"><i class="barra" style="width:${pct}%" data-tip="${esc(`<b>${brl(x.gasto, true)}</b> ${x.cat}${x.meta ? `<br>meta ${brl(x.meta)} · ${r}% dela` : ''}`)}"></i>
        ${comMeta && x.meta ? `<i class="meta" style="left:${(x.meta / escala) * 100}%" data-tip="${esc(`<b>${brl(x.meta)}</b> meta de ${x.cat}`)}"></i>` : ''}</div>
      <span class="val"><span class="cat-cel">${esc(x.cat)}</span><b>${brl(x.gasto)}</b>${comMeta && cls !== 'bom' ? `<span class="estado ${cls}">${ico}${nome}</span>` : ''}</span></div>`; }).join('');
  const grade = `<div class="eixo" aria-hidden="true">${ticks.map((t) => `<span style="left:${(t / escala) * 100}%">${t ? (t / 1000).toLocaleString('pt-BR') + ' mil' : '0'}</span>`).join('')}</div>`;
  const graf = `<div class="legenda"><span><i class="sw" style="background:var(--s1)"></i>gasto até agora</span>${comMeta ? '<span><i class="sw risco"></i>meta da categoria</span>' : ''}</div>
    <div class="barras"><div class="camada" aria-hidden="true">${ticks.map((t) => `<i class="gl" style="left:${(t / escala) * 100}%"></i>`).join('')}</div>${linhas}</div>${grade}`;
  const outDe = (c) => out.find((o) => o.cat === c)?.gasto;
  const tab = tabela(['Categoria', 'Gasto', 'Meta', '% da meta', 'Outubro', 'Situação'],
    rows.map((x) => { const s = situacao(x); return [esc(x.cat), brl(x.gasto, true), x.meta ? brl(x.meta) : '—', x.meta ? Math.round((x.gasto / x.meta) * 100) + '%' : '—', outDe(x.cat) != null ? brl(outDe(x.cat), true) : '—', `<span class="estado ${s[0]}">${s[1]}${s[2]}</span>`]; }), [1, 2, 3, 4]);
  const corpo = `
    <div class="topo"><div><div class="heroi">${brl(total)}</div><p class="suave">gastos de novembro até agora, nas ${rows.length} categorias</p></div>
      <div class="medidor"><div class="r"><span>do orçamento do mês</span><b>${Math.round((total / orc) * 100)}%</b></div><div class="trilho"><i style="width:${Math.min(100, (total / orc) * 100)}%"></i></div><small class="suave">${brl(total)} de ${brl(orc)}</small></div></div>
    <div class="stats"><div class="stat"><div class="r">${I.ok}Dentro da meta</div><div class="v">${dentro} de ${rows.length}</div><div class="d">categorias</div></div>
      ${acima.map((x) => `<div class="stat"><div class="r"><span class="estado mal">${I.alerta}acima da meta</span></div><div class="v">${esc(x.cat)}</div><div class="d">${brl(x.gasto - x.meta, true)} acima de ${brl(x.meta)}</div></div>`).join('')}
      ${out.length ? `<div class="stat"><div class="r">Outubro inteiro</div><div class="v">${brl(out.reduce((s, x) => s + x.gasto, 0))}</div><div class="d">${out.length} categorias, mês fechado</div></div>` : ''}</div>
    ${vis('Por categoria', graf, tab)}`;
  const css = `.topo{display:flex;flex-wrap:wrap;gap:18px 40px;align-items:flex-end;margin-bottom:20px}
    .medidor{flex:1 1 220px;max-width:340px}.medidor .r{display:flex;justify-content:space-between;font-size:12px;color:var(--fg-suave);margin-bottom:6px}.medidor b{color:var(--fg)}
    .trilho{height:8px;border-radius:99px;background:var(--q0);overflow:hidden;margin-bottom:4px}.trilho i{display:block;height:100%;border-radius:99px;background:var(--s1)}
    .barras{position:relative;display:grid;gap:8px;padding:4px 0}
    .camada{position:absolute;top:0;bottom:0;left:122px;right:182px;pointer-events:none}
    .gl{position:absolute;top:0;bottom:0;width:1px;background:var(--grade)}
    .lin{display:grid;grid-template-columns:110px minmax(0,1fr) 170px;align-items:center;gap:12px;min-height:26px;position:relative}
    .cat{font-size:13px}.cat-cel{display:none}
    .pista{position:relative;height:26px}
    .barra{position:absolute;left:0;top:6px;height:14px;background:var(--s1);border-radius:0 4px 4px 0}
    .meta{position:absolute;top:1px;width:2px;height:24px;margin-left:-1px;background:var(--fg-suave);border-radius:1px}
    .val{display:flex;align-items:center;gap:10px;font-size:13px;font-variant-numeric:tabular-nums;white-space:nowrap}
    .eixo{position:relative;height:18px;margin:4px 182px 0 122px;font-size:11px;color:var(--fg-fraco)}
    .eixo span{position:absolute;transform:translateX(-50%);white-space:nowrap}
    .eixo span:first-child{transform:none}
    @media (max-width:640px){.lin{grid-template-columns:1fr;gap:0}.cat{display:none}.cat-cel{display:inline;margin-right:auto;font-size:13px}.val{order:-1}
      .camada{left:0;right:0}.eixo{margin:4px 0 0}.eixo span:last-child{transform:translateX(-100%)}}`;
  return casca({ titulo: 'Gastos de novembro', tipo: 'Gráfico', icone: I.grafico, sub: `Quanto já saiu em cada categoria${comMeta ? ', contra a meta de cada uma' : ''}. Atualizado pelo /check-financas.`,
    corpo, tema, publico, retratoDe, fontes: ['financas/2026-11.md', 'financas/2026-10.md'], extraCss: css });
}

// ====================================================================================================== 3. quanto guardar para Lisboa
function guardarLisboa({ tema, publico, retratoDe }) {
  const meta = +prop('financas/metas.md', 'meta') || 14000, guardado = +prop('financas/metas.md', 'guardado') || 9350, ida = prop('viagens/lisboa-2027.md', 'ida') || '2027-03-12';
  const D = { meta, guardado, ida: dm(ida), prazoIdx: 2, meses: ['dezembro', 'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro'],
    curtos: ['dez', 'jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov'], anos: [2026, 2027, 2027, 2027, 2027, 2027, 2027, 2027, 2027, 2027, 2027, 2027] };
  const falta = Math.max(0, meta - guardado), paraPrazo = Math.ceil(falta / 3 / 50) * 50;
  const corpo = `
    <div class="calc">
      <div class="ctl"><label for="mes">Guardar por mês</label><output id="valor" for="mes">${brl(1550)}</output>
        <input type="range" id="mes" min="500" max="3000" step="50" value="1550" aria-describedby="frase"><div class="lim suave"><span>R$ 500</span><span>R$ 3.000</span></div></div>
      <div class="res"><p class="suave r">a meta de ${brl(meta)} chega em</p><div class="heroi" id="chega">fevereiro</div><p id="estado"></p></div>
    </div>
    <p class="frase" id="frase"></p>
    <div class="stats"><div class="stat"><div class="r">Guardado</div><div class="v">${brl(guardado)}</div><div class="d">${Math.round((guardado / meta) * 100)}% da meta</div></div>
      <div class="stat"><div class="r">Falta</div><div class="v">${brl(falta)}</div><div class="d">até ${brl(meta)}</div></div>
      <div class="stat"><div class="r">Para o prazo</div><div class="v">${brl(paraPrazo)}/mês</div><div class="d">3 depósitos: dez, jan e fev</div></div></div>
    ${vis('Mês a mês', '<div id="g"></div>', '<div id="tb"></div>')}`;
  const css = `.calc{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:24px;align-items:end;margin-bottom:14px}
    .ctl label{display:block;font-size:12px;color:var(--fg-suave)} .ctl output{display:block;font-size:30px;font-weight:600;margin:2px 0 8px}
    input[type=range]{width:100%;accent-color:var(--link);height:22px}
    .lim{display:flex;justify-content:space-between;font-size:11px}
    .res .r{font-size:12px} .res .heroi{margin:2px 0 6px}
    .frase{font-size:15px;margin-bottom:20px;max-width:70ch}
    @media (max-width:640px){.calc{grid-template-columns:1fr;gap:12px}}`;
  const js = roda(function (D) {
    const $ = (s) => document.querySelector(s), inp = $('#mes');
    const calc = (x) => { const falta = Math.max(0, D.meta - D.guardado), n = Math.max(1, Math.ceil(falta / x)), prazo = D.prazoIdx + 1;
      return { falta, n, folga: D.guardado + x * prazo - D.meta, idx: n - 1 }; };
    const desenha = () => {
      const x = +inp.value, c = calc(x), mes = D.meses[Math.min(c.idx, 11)], ano = D.anos[Math.min(c.idx, 11)];
      $('#valor').textContent = brl(x);
      $('#chega').textContent = c.idx > 11 ? 'mais de um ano' : `${mes}${ano !== 2027 ? ' de ' + ano : ''}`;
      const dentro = c.idx <= D.prazoIdx, antesDaViagem = c.idx === 3;
      $('#estado').innerHTML = dentro ? `<span class="estado bom">${'<svg class="ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="8" cy="8" r="6"/><path d="m5.5 8.2 1.8 1.8 3.3-3.6"/></svg>'}dentro do prazo de fevereiro</span>`
        : `<span class="estado ${antesDaViagem ? 'atencao' : 'mal'}"><svg class="ic" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M8 2.2 14.2 13H1.8Z"/><path d="M8 6.4v3M8 11.2h.01"/></svg>${antesDaViagem ? `depois do prazo, antes da viagem (${D.ida})` : 'depois da viagem'}</span>`;
      const prazo = Math.ceil(c.falta / 3 / 50) * 50;
      $('#frase').innerHTML = dentro ? `Guardando <b>${brl(x)}</b> por mês, você chega em <b>${mes}</b>, com <b>${brl(Math.max(0, c.folga))}</b> de folga em fevereiro.`
        : `Guardando <b>${brl(x)}</b> por mês, você chega em <b>${mes}</b>: ${c.idx - D.prazoIdx} ${c.idx - D.prazoIdx === 1 ? 'mês' : 'meses'} depois do prazo. Para fechar em fevereiro, guarde <b>${brl(prazo)}</b> por mês.`;
      // colunas: hoje (o guardado) e um mês por depósito, até o mês em que a meta fecha (no mínimo até o prazo)
      const nCols = Math.min(12, Math.max(c.n, D.prazoIdx + 1)), cols = [{ r: 'hoje', v: D.guardado, dep: 0 }];
      for (let k = 0; k < nCols; k++) cols.push({ r: D.curtos[k], v: Math.min(D.meta, D.guardado + x * (k + 1)), dep: Math.min(x, D.meta - (D.guardado + x * k)), k });
      const el = $('#g'), W = Math.max(280, el.clientWidth), H = 220, m = { l: 52, r: 12, t: 22, b: 30 }, w = W - m.l - m.r, h = H - m.t - m.b;
      const top = Math.ceil((D.meta * 1.08) / 2000) * 2000, y = (v) => m.t + h - (v / top) * h, bw = Math.min(24, (w / cols.length) * 0.56), step = w / cols.length;
      let s = '';
      for (let t = 0; t <= top; t += 4000) s += `<line class="grade" x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}"/><text x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end">${t ? t / 1000 + ' mil' : '0'}</text>`;
      cols.forEach((cl, i) => { const cx = m.l + step * i + step / 2, yy = y(cl.v), hh = m.t + h - yy, r = Math.min(4, hh);
        const fecha = cl.k === c.idx, dica = `<b>${brl(cl.v)}</b> guardados${cl.k === undefined ? ' hoje' : ` em ${D.meses[cl.k]}`}${cl.k !== undefined ? `<br>depósito de ${brl(cl.dep)}` : ''}`;
        s += `<path d="M${cx - bw / 2} ${m.t + h}V${yy + r}q0 -${r} ${r} -${r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${m.t + h}Z" style="fill:var(--s1);opacity:${cl.k === undefined ? 0.55 : 1}" data-tip="${escH(dica)}"/>`;
        s += `<rect x="${cx - step / 2}" y="${m.t}" width="${step}" height="${h}" fill="transparent" data-tip="${escH(dica)}"/>`;
        s += `<text x="${cx}" y="${H - 10}" text-anchor="middle" class="${cl.k === D.prazoIdx ? 'forte' : ''}">${cl.r}</text>`;
        if (fecha) s += `<text x="${cx}" y="${yy - 7}" text-anchor="middle" class="forte">${brl(cl.v)}</text>`; });
      s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(D.meta)}" y2="${y(D.meta)}" style="stroke:var(--fg-suave);stroke-width:1"/><text x="${m.l + 4}" y="${y(D.meta) - 6}">meta ${brl(D.meta)}</text>`;
      s += `<line class="base" x1="${m.l}" x2="${W - m.r}" y1="${m.t + h}" y2="${m.t + h}"/>`;
      el.innerHTML = svgEl(W, H, s) + `<p class="suave" style="font-size:12px;margin-top:4px">Em negrito, fevereiro: o prazo da meta. A coluna mais clara é o que já está guardado.</p>`;
      $('#tb').innerHTML = `<table class="t"><thead><tr><th>Mês</th><th class="n">Depósito</th><th class="n">Acumulado</th><th class="n">Falta</th></tr></thead><tbody>${cols.map((cl) => `<tr><td>${cl.k === undefined ? 'hoje' : D.meses[cl.k] + ' ' + D.anos[cl.k]}</td><td class="n">${cl.k === undefined ? '—' : brl(cl.dep)}</td><td class="n">${brl(cl.v)}</td><td class="n">${brl(D.meta - cl.v)}</td></tr>`).join('')}</tbody></table>`;
    };
    inp.addEventListener('input', desenha); addEventListener('resize', desenha); desenha();
  }, D);
  return casca({ titulo: 'Quanto guardar para Lisboa', tipo: 'Calculadora', icone: I.calc, sub: `A meta é ${brl(meta)} até fevereiro de 2027; a viagem sai em ${dm(ida)} de 2027. Mexa no valor e veja quando a meta fecha.`,
    corpo, tema, publico, retratoDe, fontes: ['financas/metas.md', 'viagens/lisboa-2027.md'], extraCss: css, scripts: js });
}

// ====================================================================================================== 4. Lisboa em 14 dias
function lisboaRoteiro({ tema, versao, publico, retratoDe }) {
  const v = versao || 2, c = 'viagens/lisboa-2027.md', txt = texto(c);
  const ida = prop(c, 'ida') || '2027-03-12', volta = prop(c, 'volta') || '2027-03-26', teto = prop(c, 'teto') || 3600, menor = prop(c, 'menor_preco') || 3480;
  let blocos = [...txt.matchAll(/^- (\d+)[–-](\d+):\s*([^(\n]+?)(?:\s*\(([^)]+)\))?\s*$/gm)].map((m) => { let lugar = m[3].trim(), nota = '';
    const k = lugar.indexOf(', '); if (k > 0) { nota = lugar.slice(k + 2); lugar = lugar.slice(0, k); }
    return { ini: +m[1], fim: +m[2], lugar, itens: m[4] ? m[4].split(',').map((s) => s.trim()) : [], nota }; });
  if (!blocos.length) blocos = [{ ini: 12, fim: 18, lugar: 'Lisboa', itens: ['Alfama', 'Belém', 'LX Factory'], nota: '' }, { ini: 19, fim: 21, lugar: 'Sintra e Cascais', itens: [], nota: '' }, { ini: 22, fim: 26, lugar: 'Porto', itens: [], nota: 'de trem' }];
  if (v === 1) blocos = blocos.filter((b) => !/sintra/i.test(b.lugar)).map((b, k, a) => (k === 0 && a[1] ? { ...b, fim: a[1].ini - 1 } : b));
  const hosp = /\*\*Hospedagem:\*\*\s*([^\n]+)/.exec(txt)?.[1]?.replace(/\.$/, '') || 'Alfama ou Graça, até € 90 a diária';
  const d0 = dia(ida), d1 = dia(volta), dias = []; for (let d = new Date(d0); d <= d1; d.setDate(d.getDate() + 1)) dias.push(new Date(d));
  const mes = MESES[d0.getMonth()], cores = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)'];
  const n = dias.length, deQuem = (dd) => blocos.findIndex((b) => dd >= b.ini && dd <= b.fim);
  const faixa = `<div class="faixa" style="grid-template-columns:repeat(${n},minmax(0,1fr))">
      ${blocos.map((b, k) => `<div class="rot" style="grid-column:${b.ini - d0.getDate() + 1} / ${b.fim - d0.getDate() + 2}">${esc(b.lugar)}</div>`).join('')}
      ${blocos.map((b, k) => `<div class="seg-d" style="grid-column:${b.ini - d0.getDate() + 1} / ${b.fim - d0.getDate() + 2};background:${cores[k]}" data-tip="${esc(`<b>${b.ini}–${b.fim} ${mes}</b> · ${b.fim - b.ini + 1} dias<br>${b.lugar}${b.nota ? ', ' + b.nota : ''}`)}"></div>`).join('')}
      ${dias.map((d) => `<div class="dd ${deQuem(d.getDate()) < 0 ? 'fora' : ''}"><b>${d.getDate()}</b><span>${SEM[d.getDay()]}</span></div>`).join('')}
    </div>
    <div class="legenda" style="margin-top:10px">${blocos.map((b, k) => `<span><i class="sw" style="background:${cores[k]}"></i>${esc(b.lugar)} · ${b.fim - b.ini + 1} dias</span>`).join('')}</div>`;
  const lista = blocos.map((b, k) => `<li><i class="sw" style="background:${cores[k]}"></i><div><div class="q"><b>${b.ini}–${b.fim} de ${MESES_L[d0.getMonth()]}</b><span class="suave">${SEM[new Date(d0.getFullYear(), d0.getMonth(), b.ini).getDay()]} a ${SEM[new Date(d0.getFullYear(), d0.getMonth(), b.fim).getDay()]} · ${b.fim - b.ini + 1} dias</span></div>
      <h3>${esc(b.lugar)}${b.nota ? `<span class="suave" style="font-weight:400">, ${esc(b.nota)}</span>` : ''}</h3>${b.itens.length ? `<p class="itens">${b.itens.map((x) => `<span class="chip">${esc(x)}</span>`).join('')}</p>` : ''}</div></li>`).join('');
  const info = `<div class="info">
      <div class="stat"><div class="r">${I.aviao}Voo</div><div class="v">GRU → LIS</div><div class="d">ida ${dm(ida)}, volta ${dm(volta)}${publico ? '' : ` · teto ${brl(teto)}, menor preço ${brl(menor)}`}</div></div>
      <div class="stat"><div class="r">${I.casa}Hospedagem</div><div class="v">${esc(hosp.split(',')[0])}</div><div class="d">${publico ? 'a reservar' : esc(hosp.split(',').slice(1).join(',').trim() || '')}</div></div>
      ${publico ? '' : `<div class="stat"><div class="r">${I.pessoa}Vai comigo</div><div class="v">Ana</div><div class="d">a viagem inteira, ${dm(ida)} a ${dm(volta)}</div></div>`}</div>`;
  const corpo = `${faixa}<ol class="blocos">${lista}</ol>${info}`;
  const css = `.faixa{display:grid;column-gap:2px;row-gap:6px;align-items:end;margin-top:4px}
    .rot{grid-row:1;font-size:13px;font-weight:600;line-height:1.25;padding:0 2px}
    .seg-d{grid-row:2;height:28px;border-radius:4px}
    .dd{grid-row:3;text-align:center;font-size:12px;line-height:1.2;color:var(--fg-suave)}.dd b{display:block;color:var(--fg);font-weight:600}.dd span{font-size:10px}
    .dd.fora{opacity:.5}
    .blocos{list-style:none;padding:0;margin:26px 0 22px;display:grid;gap:0;border:1px solid var(--borda);border-radius:6px}
    .blocos li{display:grid;grid-template-columns:10px 1fr;gap:14px;padding:14px 16px;border-bottom:1px solid var(--borda-sutil)}.blocos li:last-child{border-bottom:0}
    .blocos .sw{height:100%;min-height:40px;width:4px;border-radius:2px}
    .q{display:flex;flex-wrap:wrap;gap:4px 10px;font-size:13px;margin-bottom:2px}
    .itens{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}
    .info{display:flex;flex-wrap:wrap;gap:12px}.info .v{white-space:normal}
    @media (max-width:560px){.dd span{display:none}.rot{font-size:11px}}`;
  return casca({ titulo: `Lisboa em ${n - 1} dias`, tipo: 'Linha do tempo', icone: I.linha, sub: `${d0.getDate()} a ${d1.getDate()} de ${MESES_L[d0.getMonth()]} de ${d0.getFullYear()}. ${blocos.map((b) => b.lugar).join(', ').replace(/, ([^,]*)$/, ' e $1')}.`,
    corpo, tema, publico, retratoDe, fontes: [c, 'viagens/documentos.md'], extraCss: css });
}

// ====================================================================================================== 5. humor e treino
function lerDias() {
  const out = [];
  for (let d = 12; d <= 26; d++) { const c = `diario/2026-11-${String(d).padStart(2, '0')}.md`, a = arquivo(c); if (!a) continue;
    const h = prop(c, 'humor'), s = horas(prop(c, 'sono')); out.push({ iso: `2026-11-${String(d).padStart(2, '0')}`, humor: +h || null, treinou: !!prop(c, 'treinou'), sono: s, sonoTxt: String(prop(c, 'sono') || '') }); }
  return out.filter((x) => x.humor);
}
function humorTreino({ tema, publico, retratoDe }) {
  const dias = lerDias().map((x) => ({ ...x, rot: dm(x.iso), dia: +x.iso.slice(8), sem: SEM[dia(x.iso).getDay()] }));
  const com = dias.filter((x) => x.treinou), sem = dias.filter((x) => !x.treinou), media = (l) => (l.length ? l.reduce((s, x) => s + x.humor, 0) / l.length : 0);
  const mc = media(com), ms = media(sem);
  const corpo = `
    <p class="lead">Nos dias com treino o humor médio foi <b>${virg(mc)}</b>; sem treino, <b>${virg(ms)}</b>.</p>
    <div class="stats"><div class="stat"><div class="r"><i class="sw pt" style="background:var(--s1)"></i>Com treino</div><div class="v">${virg(mc)}</div><div class="d">humor médio · ${com.length} dias</div></div>
      <div class="stat"><div class="r"><i class="sw pt" style="background:var(--s2)"></i>Sem treino</div><div class="v">${virg(ms)}</div><div class="d">humor médio · ${sem.length} dias</div></div>
      <div class="stat"><div class="r">Cuidado ao ler</div><div class="v" style="font-size:15px;white-space:normal;line-height:1.35;margin-top:4px">${dias.length} dias ainda é pouco para concluir</div></div></div>
    ${vis('Humor por dia', '<div class="legenda"><span><i class="sw pt" style="background:var(--s1)"></i>com treino</span><span><i class="sw pt" style="background:var(--s2)"></i>sem treino</span></div><div id="g1"></div>',
      tabela(['Dia', 'Humor', 'Treino', 'Sono'], dias.map((x) => [`${x.sem}, ${x.rot}`, `${x.humor} de 5`, x.treinou ? 'sim' : 'não', esc(x.sonoTxt || '—')]), [1, 3]))}
    <section class="vis"><div class="vis-cab"><h2>Sono por noite</h2></div><div id="g2"></div></section>`;
  const js = roda(function (D) {
    const desenha = () => {
      const el = document.getElementById('g1'); if (!el || !el.offsetParent) return;
      const W = Math.max(280, el.clientWidth), H = 230, m = { l: 34, r: 14, t: 12, b: 34 }, w = W - m.l - m.r, h = H - m.t - m.b, n = D.length;
      const x = (i) => m.l + (w / n) * (i + 0.5), y = (v) => m.t + h - ((v - 1) / 4) * h, cada = w / n < 26 ? 2 : 1;
      let s = '';
      for (let v = 1; v <= 5; v++) s += `<line class="grade" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${m.l - 10}" y="${y(v) + 4}" text-anchor="end">${v}</text>`;
      D.forEach((d, i) => { if (i % cada === 0 || i === n - 1) s += `<text x="${x(i)}" y="${H - 18}" text-anchor="middle">${d.dia}</text><text x="${x(i)}" y="${H - 5}" text-anchor="middle" style="font-size:10px;fill:var(--fg-fraco)">${d.sem}</text>`; });
      D.forEach((d, i) => { const dica = `<b>${d.humor} de 5</b> humor<br>${d.sem}, ${d.rot} · ${d.treinou ? 'treinou' : 'não treinou'}`;
        s += `<g data-tip="${escH(dica)}"><circle cx="${x(i)}" cy="${y(d.humor)}" r="12" fill="transparent"/><circle cx="${x(i)}" cy="${y(d.humor)}" r="5.5" style="fill:var(${d.treinou ? '--s1' : '--s2'});stroke:var(--bg);stroke-width:2"/></g>`; });
      el.innerHTML = svgEl(W, H, s) + '<p class="suave" style="font-size:12px;margin-top:2px">Humor de 1 (dia ruim) a 5 (dia ótimo), anotado no diário.</p>';
      const e2 = document.getElementById('g2'), H2 = 170, m2 = { l: 34, r: 34, t: 14, b: 22 }, w2 = W - m2.l - m2.r, h2 = H2 - m2.t - m2.b, top = 9, y2 = (v) => m2.t + h2 - (v / top) * h2;
      const bw = Math.min(24, (w2 / n) * 0.55), x2 = (i) => m2.l + (w2 / n) * (i + 0.5), menor = D.reduce((a, d, i) => (d.sono != null && (a < 0 || d.sono < D[a].sono) ? i : a), -1);
      let t = '';
      for (let v = 0; v <= top; v += 3) t += `<line class="grade" x1="${m2.l}" x2="${W - m2.r}" y1="${y2(v)}" y2="${y2(v)}"/><text x="${m2.l - 10}" y="${y2(v) + 4}" text-anchor="end">${v} h</text>`;
      D.forEach((d, i) => { if (d.sono == null) return; const yy = y2(d.sono), hh = m2.t + h2 - yy, r = Math.min(4, hh), cx = x2(i);
        t += `<path d="M${cx - bw / 2} ${m2.t + h2}V${yy + r}q0 -${r} ${r} -${r}h${bw - 2 * r}q${r} 0 ${r} ${r}V${m2.t + h2}Z" style="fill:var(--s3)" data-tip="${escH(`<b>${d.sonoTxt}</b> de sono<br>noite antes de ${d.sem}, ${d.rot}`)}"/>`;
        if (i % cada === 0 || i === n - 1) t += `<text x="${cx}" y="${H2 - 6}" text-anchor="middle">${d.dia}</text>`; });
      t += `<line x1="${m2.l}" x2="${W - m2.r}" y1="${y2(7)}" y2="${y2(7)}" style="stroke:var(--fg-suave);stroke-width:1"/><text x="${W - m2.r + 4}" y="${y2(7) + 4}">meta</text>`;
      t += `<line class="base" x1="${m2.l}" x2="${W - m2.r}" y1="${m2.t + h2}" y2="${m2.t + h2}"/>`;
      e2.innerHTML = svgEl(W, H2, t) + `<p class="suave" style="font-size:12px;margin-top:2px">A linha é a meta de 7 h. A noite mais curta: <b>${D[menor].sonoTxt}</b>, ${D[menor].sem}, ${D[menor].rot}.</p>`;
    };
    addEventListener('resize', desenha); desenha();
  }, dias);
  return casca({ titulo: 'Humor e treino', tipo: 'Gráfico', icone: I.grafico, sub: `Os ${dias.length} dias do diário, de ${dias[0] ? dias[0].rot : '12 nov'} a ${dias.length ? dias[dias.length - 1].rot : '26 nov'}: o humor anotado e se houve treino.`,
    corpo, tema, publico, retratoDe, fontes: ['diario/', 'ideias/Dias com treino melhoram meu humor.md'], extraCss: '.lead{font-size:16px;margin:-6px 0 16px}', scripts: js });
}

// ====================================================================================================== 6. hábitos do ano em 3D
function habitos3d({ tema, publico, retratoDe }) {
  const H = (loja.habitos || []).map((s) => s.map((v) => Math.round(v * 6)));
  // o último dia com registro é a quarta, 25 nov 2026 (semana 52, dia 3); dali em diante não aconteceu ainda
  const fim = new Date(2026, 10, 23), dataDe = (s, d) => { const x = new Date(fim); x.setDate(x.getDate() + (s - (H.length - 1)) * 7 + d); return x; };
  const futuro = (s, d) => s === H.length - 1 && d > 2;
  const reais = []; H.forEach((sm, s) => sm.forEach((v, d) => { if (!futuro(s, d)) reais.push(v); }));
  const fortes = reais.filter((v) => v >= 4).length;
  let seq = 0, melhor = 0; for (const v of reais) { seq = v >= 4 ? seq + 1 : 0; melhor = Math.max(melhor, seq); }
  const porDia = [0, 1, 2, 3, 4, 5, 6].map((d) => { const vs = H.map((s, k) => (futuro(k, d) ? null : s[d])).filter((v) => v != null); return vs.reduce((a, b) => a + b, 0) / vs.length; });
  const NOMES = ['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom'], forte = porDia.indexOf(Math.max(...porDia)), fraco = porDia.indexOf(Math.min(...porDia));
  const media = reais.reduce((a, b) => a + b, 0) / reais.length, ult30 = reais.slice(-30), m30 = ult30.reduce((a, b) => a + b, 0) / ult30.length;
  // a tabela: por mês (do dia de cada coluna)
  const meses = new Map(); H.forEach((sm, s) => sm.forEach((v, d) => { if (futuro(s, d)) return; const x = dataDe(s, d), k = `${x.getFullYear()}-${x.getMonth()}`;
    const o = meses.get(k) || { rot: `${MESES_L[x.getMonth()]} ${x.getFullYear()}`, n: 0, soma: 0, fortes: 0 }; o.n++; o.soma += v; o.fortes += v >= 4; meses.set(k, o); }));
  const D = { H, fim: [2026, 10, 23], futuroS: H.length - 1, futuroD: 2, meses: MESES };
  const corpo = `
    <div class="g3"><div class="cena" id="cena" aria-label="Os dias do ano como colunas: quanto mais alta, mais hábitos feitos"><div class="plano" id="plano"></div></div>
      <aside class="lado">
        <div class="stat"><div class="r">Dias com 4 ou mais</div><div class="v">${fortes}</div><div class="d">de ${reais.length} dias com registro</div></div>
        <div class="stat"><div class="r">Melhor sequência</div><div class="v">${melhor} ${melhor === 1 ? 'dia' : 'dias'}</div><div class="d">seguidos com 4 ou mais</div></div>
        <div class="stat"><div class="r">Média por dia</div><div class="v">${virg(media)} de 6</div><div class="d">últimos 30 dias: ${virg(m30)}</div></div>
        <div class="stat"><div class="r">Dia mais forte</div><div class="v">${NOMES[forte]}</div><div class="d">o mais fraco: ${NOMES[fraco]} (${virg(porDia[fraco])})</div></div>
      </aside></div>
    <div class="ctl"><div class="legenda ramp"><span>nenhum</span>${[0, 1, 2, 3, 4, 5, 6].map((k) => `<i class="sw" style="background:var(--q${k})" title="${k} de 6"></i>`).join('')}<span>6 de 6 hábitos</span></div>
      <span class="suave dica">arraste para girar</span><div class="seg"><button id="inclinado" class="on">Inclinado</button><button id="cima">De cima</button></div></div>
    ${vis('Mês a mês', '', tabela(['Mês', 'Dias', 'Média', 'Dias com 4+'], [...meses.values()].map((o) => [o.rot, o.n, virg(o.soma / o.n), o.fortes]), [1, 2, 3]))}`;
  const css = `.g3{display:grid;grid-template-columns:minmax(0,1fr) 200px;gap:16px;align-items:stretch}
    .cena{position:relative;height:330px;perspective:1500px;perspective-origin:50% 30%;overflow:hidden;border:1px solid var(--borda);border-radius:6px;background:var(--bg-sutil);cursor:grab;touch-action:none;user-select:none}
    .cena.arr{cursor:grabbing}
    .plano{position:absolute;left:50%;top:52%;width:${H.length * 14}px;height:${7 * 14}px;margin:-${7 * 7}px 0 0 -${H.length * 7}px;transform-style:preserve-3d;transition:transform .5s ease}
    .cena.arr .plano{transition:none}
    .c{position:absolute;width:11px;height:11px;transform-style:preserve-3d}
    .c i{position:absolute;display:block}
    .c .t{left:0;top:0;width:11px;height:11px}
    .c .f0,.c .f1{left:0;width:11px;transform-origin:top;transform:rotateX(90deg)} .c .f0{top:0} .c .f1{top:11px}
    .c .l0,.c .l1{top:0;height:11px;transform-origin:left;transform:rotateY(-90deg)} .c .l0{left:0} .c .l1{left:11px}
    .c.vazio .t{background:var(--q0)} .c.fut .t{background:none;outline:1px solid var(--borda-sutil);outline-offset:-1px}
    .mes{position:absolute;top:104px;font-size:11px;color:var(--fg-suave);white-space:nowrap}
    .lado{display:grid;gap:10px;align-content:start}.lado .stat{padding:10px 12px}.lado .v{font-size:19px}
    .ctl{display:flex;flex-wrap:wrap;align-items:center;gap:10px 16px;margin:12px 0 24px}
    .ramp{margin:0;gap:3px;align-items:center}.ramp .sw{width:14px;height:10px;border-radius:2px}.ramp span{margin:0 4px}
    .dica{font-size:12px;margin-left:auto}
    .ctl .seg{flex:none}
    .vis .vis-graf{display:none}.vis:not(.tab) .vis-tab{display:block}.vis-cab .seg{display:none}
    @media (max-width:720px){.g3{grid-template-columns:1fr}.lado{grid-template-columns:1fr 1fr}.cena{height:250px}.dica{margin-left:0}}`;
  const js = roda(function (D) {
    const plano = document.getElementById('plano'), cena = document.getElementById('cena');
    const hex = (s) => { s = s.replace('#', ''); return [0, 2, 4].map((k) => parseInt(s.slice(k, k + 2), 16)); };
    const tom = (c, f) => { const [r, g, b] = hex(c); return `rgb(${Math.round(r * f)},${Math.round(g * f)},${Math.round(b * f)})`; };
    const N = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
    let html = '', ultMes = -1;
    D.H.forEach((sem, s) => {
      const d0 = new Date(D.fim[0], D.fim[1], D.fim[2] + (s - D.futuroS) * 7);
      if (d0.getMonth() !== ultMes) { ultMes = d0.getMonth(); html += `<span class="mes" style="left:${s * 14}px">${D.meses[ultMes]}</span>`; }
      sem.forEach((v, d) => {
        const dt = new Date(D.fim[0], D.fim[1], D.fim[2] + (s - D.futuroS) * 7 + d), fut = s === D.futuroS && d > D.futuroD;
        const dica = fut ? `<b>${N[dt.getDay()]}, ${dt.getDate()} ${D.meses[dt.getMonth()]}</b><br>ainda sem registro` : `<b>${v} de 6</b> hábitos<br>${N[dt.getDay()]}, ${dt.getDate()} ${D.meses[dt.getMonth()]} · semana ${s + 1}`;
        html += `<div class="c ${fut ? 'fut' : v ? '' : 'vazio'}" data-v="${fut ? -1 : v}" style="left:${s * 14}px;top:${d * 14}px" data-tip="${escH(dica)}">${!fut && v ? '<i class="f0"></i><i class="f1"></i><i class="l0"></i><i class="l1"></i>' : ''}<i class="t"></i></div>`;
      });
    });
    plano.innerHTML = html;
    const pinta = () => {
      const cores = [0, 1, 2, 3, 4, 5, 6].map((k) => cor('--q' + k));
      plano.querySelectorAll('.c').forEach((c) => { const v = +c.dataset.v; if (v <= 0) return; const h = 6 + v * 9, base = cores[v];
        c.querySelector('.t').style.cssText = `background:${base};transform:translateZ(${h}px)`;
        c.querySelectorAll('.f0,.f1').forEach((f) => { f.style.height = h + 'px'; f.style.background = tom(base, 0.68); });
        c.querySelectorAll('.l0,.l1').forEach((f) => { f.style.width = h + 'px'; f.style.background = tom(base, 0.82); }); });
    };
    let rx = 58, rz = -32;
    const escala = () => Math.min(0.9, (cena.clientWidth - 24) / (D.H.length * 14 * 1.12));
    const poe = () => { plano.style.transform = `scale(${escala()}) rotateX(${rx}deg) rotateZ(${rz}deg)`; };
    let ini = null;
    cena.addEventListener('pointerdown', (e) => { ini = { x: e.clientX, y: e.clientY, rx, rz }; cena.setPointerCapture(e.pointerId); cena.classList.add('arr'); window.arrastando = true; esconderTip(); });
    cena.addEventListener('pointermove', (e) => { if (!ini) return; rz = ini.rz + (e.clientX - ini.x) * 0.35; rx = Math.max(0, Math.min(80, ini.rx - (e.clientY - ini.y) * 0.3)); poe(); });
    const solta = () => { ini = null; cena.classList.remove('arr'); window.arrastando = false; };
    cena.addEventListener('pointerup', solta); cena.addEventListener('pointercancel', solta);
    const botao = (id, a, b) => document.getElementById(id).addEventListener('click', (e) => { rx = a; rz = b; poe(); document.querySelectorAll('.ctl .seg button').forEach((x) => x.classList.toggle('on', x === e.currentTarget)); });
    botao('inclinado', 58, -32); botao('cima', 0, 0);
    addEventListener('resize', poe); addEventListener('tema', pinta);
    pinta(); poe();
  }, D);
  return casca({ titulo: 'Hábitos do ano em 3D', tipo: '3D', icone: I.cubo, sub: 'Cada coluna é um dia; a altura e o tom dizem quantos dos 6 hábitos você fez. As semanas correm da esquerda para a direita, até hoje.',
    corpo, tema, publico, retratoDe, fontes: ['habitos/2026-11.md', 'habitos/sequencias.md'], extraCss: css, scripts: js });
}

// ====================================================================================================== 7. preço da passagem
const SEM_PRECOS = [['2026-11-23', '06:00', 'TAP', 0, 3820], ['2026-11-23', '18:00', 'TAP', 0, 3790], ['2026-11-24', '06:00', 'LATAM', 1, 3710], ['2026-11-24', '18:00', 'TAP', 0, 3690],
  ['2026-11-25', '06:00', 'TAP', 0, 3650], ['2026-11-25', '18:00', 'Iberia', 1, 3590], ['2026-11-26', '00:00', 'TAP', 0, 3540], ['2026-11-26', '06:00', 'TAP', 0, 3480]]
  .map(([data, hora, companhia, escalas, preco_brl]) => ({ data, hora, companhia, escalas: String(escalas), preco_brl: String(preco_brl) }));
function precoPassagem({ tema, versao, publico, retratoDe }) {
  const lidos = csv(texto('viagens/precos.csv')), todos = (lidos.length ? lidos : SEM_PRECOS).map((r) => ({ data: r.data, hora: r.hora, cia: r.companhia, esc: +r.escalas, preco: +r.preco_brl }));
  const v = versao || 4, P = todos.slice(0, v >= 4 ? todos.length : [2, 4, 6][v - 1] || todos.length);
  const teto = +prop('viagens/lisboa-2027.md', 'teto') || 3600, ult = P[P.length - 1], pri = P[0], dif = ult.preco - pri.preco, folga = teto - ult.preco;
  const st = folga >= 0 ? ['bom', I.ok, `${brl(folga)} abaixo do teto`] : ['atencao', I.alerta, `${brl(-folga)} acima do teto`];
  const D = { P: P.map((p) => ({ ...p, rot: `${dm(p.data)} · ${p.hora}`, dia: dm(p.data), t: dia(p.data).getTime() + (+p.hora.slice(0, 2)) * 3600e3 })), teto };
  const corpo = `
    <div class="topo"><div><p class="suave r">menor preço agora · ${esc(ult.cia)}, ${ult.esc ? `${ult.esc} escala` : 'direto'}</p><div class="heroi">${brl(ult.preco)}</div>
      <p class="linha"><span class="estado ${st[0]}">${st[1]}${st[2]}</span><span class="suave">${dif <= 0 ? '−' : '+'}${brl(Math.abs(dif))} desde ${dm(pri.data)}</span></p></div></div>
    ${vis('Preço por leitura', '<div id="g"></div>', tabela(['Leitura', 'Companhia', 'Escalas', 'Preço'], D.P.map((p) => [p.rot, esc(p.cia), p.esc ? `${p.esc}` : 'direto', brl(p.preco)]), [3]))}
    <p class="suave nota">A Vigia de passagens olha GRU → LIS a cada 6 h, para 12 a 26 de março de 2027, e grava cada leitura. ${P.length} leituras até agora.</p>`;
  const css = `.topo{margin-bottom:18px}.r{font-size:12px}.linha{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:8px;font-size:13px}.nota{font-size:12px;margin-top:-8px}`;
  const js = roda(function (D) {
    const el = document.getElementById('g');
    const desenha = () => {
      if (!el.offsetParent) return;
      const W = Math.max(280, el.clientWidth), H = 250, m = { l: 56, r: 100, t: 16, b: 30 }, w = W - m.l - m.r, h = H - m.t - m.b, P = D.P;
      const t0 = P[0].t, t1 = P[P.length - 1].t, ps = P.map((p) => p.preco);
      const lo = Math.floor((Math.min(...ps, D.teto) - 80) / 100) * 100, hi = Math.ceil((Math.max(...ps, D.teto) + 40) / 100) * 100;
      const x = (t) => m.l + (t1 === t0 ? w / 2 : ((t - t0) / (t1 - t0)) * w), y = (v) => m.t + h - ((v - lo) / (hi - lo)) * h, passo = hi - lo > 600 ? 200 : 100;
      let s = '';
      for (let v = lo; v <= hi; v += passo) s += `<line class="grade" x1="${m.l}" x2="${W - m.r}" y1="${y(v)}" y2="${y(v)}"/><text x="${m.l - 8}" y="${y(v) + 4}" text-anchor="end">${(v / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 1 })} mil</text>`;
      const dias = [...new Set(P.map((p) => p.dia))];
      dias.forEach((d) => { const p = P.find((q) => q.dia === d); s += `<text x="${x(p.t)}" y="${H - 8}" text-anchor="${p === P[0] ? 'start' : 'middle'}">${d}</text>`; });
      s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(D.teto)}" y2="${y(D.teto)}" style="stroke:var(--fg-suave);stroke-width:1"/><text x="${W - m.r + 8}" y="${y(D.teto) + 4}">teto ${brl(D.teto)}</text>`;
      s += `<path d="${P.map((p, i) => `${i ? 'L' : 'M'}${x(p.t)} ${y(p.preco)}`).join('')}" style="fill:none;stroke:var(--s1);stroke-width:2;stroke-linejoin:round;stroke-linecap:round"/>`;
      P.forEach((p, i) => { s += `<circle cx="${x(p.t)}" cy="${y(p.preco)}" r="${i === P.length - 1 ? 5 : 4}" style="fill:var(--s1);stroke:var(--bg-sutil);stroke-width:2"/>`; });
      const u = P[P.length - 1]; s += `<text x="${x(u.t) + 10}" y="${y(u.preco) + 4}" class="forte">${brl(u.preco)}</text>`;
      s += `<line id="cruz" x1="0" x2="0" y1="${m.t}" y2="${m.t + h}" style="stroke:var(--fg-fraco);stroke-width:1;visibility:hidden"/><circle id="foco" r="6" style="fill:var(--s1);stroke:var(--bg-sutil);stroke-width:2;visibility:hidden"/>`;
      s += `<rect data-cruz x="${m.l - 10}" y="${m.t}" width="${w + 20}" height="${h}" fill="transparent"/>`;
      el.innerHTML = svgEl(W, H, s);
      const svg = el.querySelector('svg'), cruz = svg.querySelector('#cruz'), foco = svg.querySelector('#foco'), alvo = svg.querySelector('[data-cruz]');
      alvo.addEventListener('pointermove', (e) => { const r = svg.getBoundingClientRect(), px = e.clientX - r.left;
        let k = 0; P.forEach((p, i) => { if (Math.abs(x(p.t) - px) < Math.abs(x(P[k].t) - px)) k = i; });
        const p = P[k], ant = P[k - 1]; cruz.setAttribute('x1', x(p.t)); cruz.setAttribute('x2', x(p.t)); cruz.style.visibility = 'visible';
        foco.setAttribute('cx', x(p.t)); foco.setAttribute('cy', y(p.preco)); foco.style.visibility = 'visible';
        mostrarTip(r.left + x(p.t), r.top + y(p.preco), `<b>${brl(p.preco)}</b> <span>${p.rot}</span><br><span class="k" style="background:var(--s1)"></span>${escH(p.cia)}, ${p.esc ? p.esc + ' escala' : 'direto'}${ant ? `<br>${p.preco - ant.preco <= 0 ? '−' : '+'}${brl(Math.abs(p.preco - ant.preco))} desde a leitura anterior` : ''}`); });
      alvo.addEventListener('pointerleave', () => { cruz.style.visibility = 'hidden'; foco.style.visibility = 'hidden'; esconderTip(); });
    };
    addEventListener('resize', desenha); desenha();
  }, D);
  return casca({ titulo: 'Preço da passagem GRU → LIS', tipo: 'Gráfico', icone: I.grafico, sub: `Ida e volta para Lisboa, 12 a 26 de março de 2027, contra o seu teto de ${brl(teto)}.`,
    corpo, tema, publico, retratoDe, fontes: ['viagens/precos.csv', 'viagens/lisboa-2027.md'], extraCss: css, scripts: js });
}

// ====================================================================================================== 8. proposta Atlas
function propostaAtlas({ tema, versao, publico, retratoDe }) {
  const c = 'trabalho/proposta-cliente.md', txt = texto(c), v = versao || 2;
  const titulo = /^#\s+(.*)$/m.exec(txt)?.[1] || 'Proposta · redesenho do painel', cliente = prop(c, 'cliente') || 'Atlas Engenharia';
  let ops = tabelaMd(txt).slice(1).map((l) => ({ nome: l[0], escopo: l[1], prazo: l[2], valor: dinheiro(l[3]) }));
  if (!ops.length) ops = [{ nome: 'Essencial', escopo: '6 telas, 1 rodada', prazo: '3 semanas', valor: 18000 }, { nome: 'Completa', escopo: '14 telas, 2 rodadas, protótipo', prazo: '6 semanas', valor: 34000 }, { nome: 'Contínua', escopo: 'Completa + 3 meses de evolução', prazo: '6 semanas + 3 meses', valor: 52000 }];
  const rec = Math.min(1, ops.length - 1);
  const revisar = [...(/## A revisar\n([\s\S]*?)(\n## |\n\n[^-]|$)/.exec(txt)?.[1] || '').matchAll(/^- \[( |x)\]\s+(.*)$/gm)].map((m) => ({ feito: m[1] === 'x', t: m[2].replace(/\s*→?\s*\[\[[^\]]*\]\]/g, '').trim() }));
  const estadoInt = /\*\*Estado:\*\*\s*([^\n]+)/.exec(txt)?.[1] || '';
  const itens = (s) => s.split(/,\s*|\s\+\s/).map((x) => x.trim()).filter(Boolean);
  const cartoes = ops.map((o, k) => `<article class="op ${k === rec ? 'rec' : ''}">${k === rec ? `<span class="chip marca selo">Recomendada</span>` : ''}
      <h2>${esc(o.nome)}</h2><p class="valor">${o.valor ? brl(o.valor) : '—'}</p><p class="suave prazo">${esc(o.prazo)}</p>
      <ul>${itens(o.escopo).map((x) => `<li>${I.check}<span>${esc(x)}</span></li>`).join('')}</ul></article>`).join('');
  const corpo = `
    <p class="para">Para <b>${esc(cliente)}</b> · ${esc(titulo.replace(/^Proposta\s*·\s*/i, ''))}</p>
    <p class="lead">Três caminhos para o mesmo projeto, do essencial ao contínuo. A do meio é a que eu faria.</p>
    <div class="ops">${cartoes}</div>
    <section class="passos"><h2>Como seguimos</h2><ol><li>Vocês escolhem a opção.</li><li>O contrato vem em seguida, já com a opção escolhida.</li></ol></section>
    ${publico ? '' : `<section class="interno">${I.cadeado}<div><h3>Notas internas · não saem no link</h3>${estadoInt ? `<p class="suave">${esc(estadoInt.replace(/\*\*/g, ''))}</p>` : ''}
      <ul>${revisar.map((r) => `<li class="${r.feito ? 'feito' : ''}">${r.feito ? I.check : '<i class="caixa-v"></i>'}<span>${esc(r.t)}</span></li>`).join('')}</ul></div></section>`}`;
  const css = `.para{font-size:13px;color:var(--fg-suave);margin:-14px 0 10px}.lead{font-size:16px;margin-bottom:20px;max-width:60ch}
    .ops{display:grid;grid-template-columns:repeat(${ops.length},minmax(0,1fr));gap:14px;margin-bottom:26px}
    .op{position:relative;border:1px solid var(--borda);border-radius:6px;padding:18px 16px}
    .op.rec{border-color:var(--marca);box-shadow:0 0 0 1px var(--marca) inset}
    .selo{position:absolute;top:14px;right:12px}
    .valor{font-size:26px;font-weight:600;margin-top:10px;letter-spacing:-.01em}.prazo{font-size:13px;margin-bottom:12px}
    .op ul,.interno ul{list-style:none;padding:0;display:grid;gap:6px;font-size:13px}
    .op li,.interno li{display:flex;gap:8px;align-items:flex-start}.op li .ic{color:var(--fg-suave);margin-top:2px}
    .passos{margin-bottom:22px}.passos ol{margin:8px 0 0 18px;display:grid;gap:4px}
    .interno{display:flex;gap:12px;background:var(--bg-sutil);border:1px solid var(--borda-sutil);border-radius:6px;padding:14px 16px;color:var(--fg)}
    .interno>.ic{color:var(--fg-suave);margin-top:2px}.interno h3{margin-bottom:4px}.interno p{font-size:13px;margin-bottom:8px}
    .interno li.feito span{color:var(--fg-suave);text-decoration:line-through}
    .caixa-v{width:13px;height:13px;border:1.5px solid var(--fg-fraco);border-radius:3px;flex:none;margin-top:3px}
    @media (max-width:720px){.ops{grid-template-columns:1fr}}`;
  const chips = v === 1 ? '<span class="chip" style="margin-left:6px">rascunho</span>' : '';
  return casca({ titulo: 'Proposta Atlas · uma página', tipo: 'Página', icone: I.pagina, corpo, tema, publico, retratoDe, chips, fontes: [c, 'trabalho/reunioes/2026-11-24-kickoff.md'], extraCss: css });
}

// ====================================================================================================== o despachante
const FAZ = { apartamentos, 'gastos-novembro': gastosNovembro, 'guardar-lisboa': guardarLisboa, 'lisboa-roteiro': lisboaRoteiro, 'humor-treino': humorTreino,
  'habitos-3d': habitos3d, 'preco-passagem': precoPassagem, 'proposta-atlas': propostaAtlas };
export function documento(id, { tema = 'escuro', versao = null, publico = false, retratoDe = null } = {}) {
  const f = FAZ[id];
  if (!f) return casca({ titulo: 'Artefato não encontrado', tipo: 'Artefato', corpo: `<p class="suave">Nada com o nome <code>${esc(id)}</code>.</p>`, tema, publico, retratoDe });
  return f({ tema, versao, publico, retratoDe });
}

// ====================================================================================================== genéricos
// uma nota que virou página para compartilhar: o corpo já vem em HTML; as ligações viram texto
export function docDeNota({ titulo, html, tema = 'escuro', publico = false, fontes = [], retratoDe = null }) {
  const css = `.nota{max-width:72ch;font-size:15px;line-height:1.65}
    .nota h2{font-size:19px;margin:26px 0 8px}.nota h3{font-size:15px;margin:20px 0 6px}.nota p,.nota ul,.nota ol,.nota blockquote,.nota table{margin-bottom:12px}
    .nota ul,.nota ol{padding-left:22px}.nota li{margin:3px 0}.nota li.chk{list-style:none;margin-left:-20px;display:flex;gap:8px;align-items:flex-start}.nota li.chk input{margin-top:6px}
    .nota a{color:inherit;text-decoration:none;pointer-events:none}.nota a.mem-wl{border-bottom:1px solid var(--borda)}
    .nota code{background:var(--bg-sutil);border:1px solid var(--borda-sutil);border-radius:4px;padding:0 4px}
    .nota blockquote{border-left:3px solid var(--borda);padding-left:12px;color:var(--fg-suave)}
    .nota table{border-collapse:collapse;font-size:13px;display:block;overflow-x:auto}.nota th,.nota td{border-bottom:1px solid var(--borda-sutil);padding:6px 10px;text-align:left}.nota th{color:var(--fg-suave);font-size:12px}
    .nota .mem-callout{border:1px solid var(--borda);border-left:3px solid var(--link);border-radius:6px;padding:10px 14px;margin-bottom:12px;background:var(--bg-sutil)}
    .nota .mem-callout.tip{border-left-color:var(--sucesso)}.nota .mem-callout.warning{border-left-color:var(--atencao)}.nota .mem-callout-t{font-weight:600;display:flex;gap:6px;align-items:center}
    .nota .mem-callout-t svg,.nota svg.ic{width:16px;height:16px}
    .nota .mem-embutida{border:1px solid var(--borda);border-radius:6px;padding:10px 14px;margin-bottom:12px}
    .nota .mem-tag{color:var(--fg-suave)} .nota mark{background:var(--marca-sutil);color:inherit}
    .nota img{max-width:100%}`;
  const corpo = `<article class="nota">${html || ''}</article>`;
  return casca({ titulo: titulo || 'Nota', tipo: 'Página', icone: I.pagina, corpo, tema, publico, fontes, retratoDe, extraCss: css,
    scripts: roda(function () { document.querySelectorAll('.nota input').forEach((i) => { i.disabled = true; }); }) });
}

// uma coluna de uma pasta (tabela de notas) que virou gráfico: barras horizontais + a tabela
export function docDeTabela({ titulo, coluna, linhas = [], unidade = '', tema = 'escuro', publico = false, fontes = [], retratoDe = null }) {
  const L = linhas.filter((l) => typeof l.valor === 'number' && isFinite(l.valor));
  const ordem = L.every((l) => /^\d{4}-\d{2}/.test(String(l.rotulo))) ? L : [...L].sort((a, b) => b.valor - a.valor);
  const fmt = (n) => (unidade === 'R$' ? brl(n, n % 1 !== 0) : `${Number(n).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}${unidade ? ' ' + unidade : ''}`);
  const max = Math.max(0, ...ordem.map((l) => l.valor)) || 1, total = ordem.reduce((s, l) => s + l.valor, 0), maior = ordem.reduce((a, l) => (!a || l.valor > a.valor ? l : a), null);
  const barras = `<div class="bars">${ordem.map((l) => `<div class="lin"><span class="rot" title="${esc(l.rotulo)}">${esc(l.rotulo)}</span><div class="pista"><i class="barra" style="width:${Math.max(0.5, (Math.max(0, l.valor) / max) * 100)}%" data-tip="${esc(`<b>${fmt(l.valor)}</b> ${esc(coluna || '')}<br>${esc(l.rotulo)}`)}"></i></div><span class="val">${fmt(l.valor)}</span></div>`).join('')}</div>`;
  const corpo = `
    <div class="stats"><div class="stat"><div class="r">${esc(coluna || 'Valor')}: maior</div><div class="v">${maior ? fmt(maior.valor) : '—'}</div><div class="d">${maior ? esc(maior.rotulo) : ''}</div></div>
      <div class="stat"><div class="r">Soma</div><div class="v">${fmt(total)}</div><div class="d">${ordem.length} ${ordem.length === 1 ? 'nota' : 'notas'}</div></div>
      <div class="stat"><div class="r">Média</div><div class="v">${ordem.length ? fmt(Math.round((total / ordem.length) * 100) / 100) : '—'}</div><div class="d">por nota</div></div></div>
    ${vis(esc(coluna || 'Valor') + ' por nota', ordem.length ? barras : '<p class="suave">Nenhuma nota com número nesta coluna.</p>', tabela(['Nota', coluna || 'Valor'], ordem.map((l) => [esc(l.rotulo), fmt(l.valor)]), [1]))}`;
  const css = `.bars{display:grid;gap:6px}
    .lin{display:grid;grid-template-columns:minmax(80px,180px) minmax(0,1fr) 96px;gap:12px;align-items:center}
    .rot{font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .pista{height:24px;position:relative;border-left:1px solid var(--borda)}
    .barra{position:absolute;left:0;top:5px;height:14px;background:var(--s1);border-radius:0 4px 4px 0}
    .val{font-size:13px;text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
    @media (max-width:560px){.lin{grid-template-columns:minmax(0,1fr) 84px}.rot{grid-column:1 / -1}.pista{grid-column:1}}`;
  return casca({ titulo: titulo || `${coluna} por nota`, tipo: 'Gráfico', icone: I.grafico, sub: `A coluna <b>${esc(coluna || '')}</b> das notas, como barras.`, corpo, tema, publico, fontes, retratoDe, extraCss: css });
}
