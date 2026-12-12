// Os artefatos dentro da Memória: a galeria (a pasta artefatos/ vista como miniaturas), a página de um artefato
// (o artefato rodando numa caixa isolada, as versões, o painel do lado e as ações) e as janelas de criar, ajustar e publicar.
// Cada <iframe data-art> que aparecer em qualquer página (nota que incorpora, entrega, aprovação) é montado sozinho.
//
// Com a ponte, a caixa é `<iframe sandbox="allow-scripts" src="http://127.0.0.1:<portaArtefatos>/v/<slug>/<n>">`, na
// origem isolada (sem `allow-same-origin`: o artefato não alcança o app, a API nem as notas fora de `de`). Sem a
// ponte, como no protótipo, o documento de exemplo vai em `srcdoc`.
// `<iframe data-art-previa="<aprovação ou execução>">` mostra a prévia exata de uma publicação esperando em Aprovações.
import '../clientes/artefatos.js';
import { ARQUIVOS, arquivo, conteudo } from '../dados/memoria.js';
import { ARTEFATOS, TIPOS_ART, MODOS, artefato, artefatoDaNota, artefatos, ultima, publicando, ajustando, incorporadoEm, docDe, dataCurta,
  criarArtefato, pedirAjuste, alternarModo, fixar, publicar, revogar, incorporar, pedidoDeApp,
  origemDosArtefatos, urlDaVersao, urlDaPrevia, carregarDetalhe, exportarDaPonte, ehWidget, alternarWidget } from '../dados/artefatos.js';
import { pilulaDominio } from '../dados/dominios.js';
import { loja } from '../loja.js';
import { ponte } from '../ponte.js';

const atr = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
const esc0 = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const curto = (c) => c.split('/').pop().replace(/\.(md|csv)$/, '');
const tema = () => document.documentElement.dataset.tema || 'escuro';
const pl = (n, um, muitos) => `${n} ${n === 1 ? um : muitos}`;

// ------------------------------------------------------------------ montar as caixas: <iframe data-art="id" [data-ver] [data-publico]>
const isolar = (f) => { f.removeAttribute('srcdoc'); f.setAttribute('sandbox', 'allow-scripts'); f.setAttribute('referrerpolicy', 'no-referrer'); };
function montarPrevia(f, id) {
  const chave = `previa:${id}:${tema()}`;
  if (f.dataset.montado === chave) return;
  f.dataset.montado = chave; isolar(f);
  urlDaPrevia(id).then((u) => { if (f.dataset.montado !== chave) return; if (u) f.src = `${u}?tema=${tema()}`; else f.removeAttribute('src'); });
}
function montar(f) {
  if (f.dataset.artPrevia) return montarPrevia(f, f.dataset.artPrevia);
  const a = artefato(f.dataset.art); if (!a) return;
  if (a.ponte && origemDosArtefatos()) {
    const publico = f.dataset.publico === '1';
    if (publico && a.esperando) return montarPrevia(f, a.esperando.aprovacao); // em Aprovações: o html exato que vai sair
    const url = urlDaVersao(a, { versao: f.dataset.ver ? +f.dataset.ver : null, publico, tema: tema() });
    if (f.dataset.montado === url) return;
    f.dataset.montado = url; isolar(f); f.src = url;
    return;
  }
  const chave = [tema(), f.dataset.ver || '', f.dataset.publico || '', ultima(a).n, a.modo, a.compartilhado ? 1 : 0].join('|');
  if (f.dataset.montado === chave) return;
  f.dataset.montado = chave;
  f.setAttribute('sandbox', 'allow-scripts');
  f.srcdoc = docDe(a, { tema: tema(), versao: f.dataset.ver ? +f.dataset.ver : null, publico: f.dataset.publico === '1' });
}
export const montarArtefatos = (raiz = document) => raiz.querySelectorAll?.('iframe[data-art], iframe[data-art-previa]').forEach(montar);
// miniaturas: o documento é desenhado em 1000×700 e reduzido ao tamanho do cartão
const ro = new ResizeObserver((es) => { for (const e of es) e.target.style.setProperty('--k', (e.contentRect.width / 1000).toFixed(4)); });
// a galeria tem centenas de cartões: a caixa de cada miniatura só nasce quando o cartão chega perto da tela
const perto = new IntersectionObserver((es) => {
  for (const e of es) {
    if (!e.isIntersecting) continue;
    const t = e.target; perto.unobserve(t);
    const a = artefato(t.dataset.artMini); if (!a || t.querySelector('iframe')) continue;
    t.insertAdjacentHTML('beforeend', `<iframe data-art="${atr(a.id)}" title="${atr(a.titulo)}" tabindex="-1" aria-hidden="true"></iframe>`);
  }
}, { rootMargin: '600px 0px' });
const vigiar = (raiz) => raiz.querySelectorAll?.('.art-thumb:not([data-ro])').forEach((t) => { t.dataset.ro = '1'; ro.observe(t); if (t.dataset.artMini) perto.observe(t); });
new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches?.('iframe[data-art], iframe[data-art-previa]')) montar(n); montarArtefatos(n); vigiar(n); if (n.matches?.('.art-thumb')) vigiar(n.parentNode); } })
  .observe(document.body, { childList: true, subtree: true });
// trocar o tema: as caixas abertas mudam na hora (o documento ouve a mensagem) e as próximas já nascem no tema novo
new MutationObserver(() => document.querySelectorAll('iframe[data-art], iframe[data-art-previa]').forEach((f) => { try { f.contentWindow?.postMessage({ tema: tema() }, '*'); } catch { /* sem janela ainda */ } }))
  .observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema'] });

// ------------------------------------------------------------------ janelas que valem fora da Memória também (a paleta abre a de criar)
function adivinharTipo(t) {
  const s = t.toLowerCase();
  if (/gr[aá]fico|evolu|compar(a|e) .* m[eê]s|por m[eê]s|curva/.test(s)) return 'grafico';
  if (/calcul|simul|quanto (guardar|preciso|falta)/.test(s)) return 'calculadora';
  if (/roteiro|linha do tempo|cronograma|dia a dia/.test(s)) return 'linha';
  if (/\b3d\b/.test(s)) return '3d';
  return 'pagina';
}
const EXEMPLOS = ['Um gráfico do meu sono nas últimas duas semanas', 'Uma página com a lista de presentes da Ana, para mostrar à família', 'Uma calculadora de quanto falta para a reserva de 6 meses'];
/** Janela "Novo artefato". `nota`: a nota de onde ele sai (Transformar em artefato); `texto`: o pedido já escrito (da paleta). */
export function novoArtefato(app, { nota = null, texto = '' } = {}) {
  const { svg, esc } = app;
  const fontes = new Set(nota ? [nota] : []);
  let tipo = nota ? 'pagina' : '';
  const j = app.janela(`<div class="janela-cab">${svg('board')}Novo artefato<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
    <div class="janela-corpo pilha art-novo">
      <label class="pilha"><span class="neg">O que você quer ver?</span>
        <textarea class="entrada" id="an-txt" rows="3" placeholder="${nota ? `Ex.: ${esc(curto(nota))} como uma página para mostrar a alguém` : 'Ex.: um gráfico do meu sono nas últimas duas semanas'}"></textarea></label>
      ${nota ? '' : `<div class="linha-flex quebra"><span class="p suave">Ideias:</span>${EXEMPLOS.map((x) => `<button class="btn p" data-ex="${atr(x)}">${esc(x)}</button>`).join('')}</div>`}
      <div class="pilha"><span class="neg">Forma</span><div class="seg art-formas" id="an-tipo"><button class="${tipo ? '' : 'on'}" data-t="">${svg('sparkle')}O Claude escolhe</button>${Object.entries(TIPOS_ART).filter(([k]) => k !== 'imagem').map(([k, [n, ic]]) => `<button class="${tipo === k ? 'on' : ''}" data-t="${k}" title="${n}">${svg(ic)}<span>${n}</span></button>`).join('')}</div></div>
      <div class="pilha"><span class="neg">Feito de</span><div class="art-fontes-ed" id="an-fontes"></div>
        <input class="entrada" id="an-nota" list="an-notas" placeholder="Acrescentar uma nota: comece a digitar o nome" autocomplete="off">
        <datalist id="an-notas">${ARQUIVOS.filter((a) => !a.c.startsWith('artefatos/') && !a.c.endsWith('CLAUDE.md')).map((a) => `<option value="${atr(a.c)}">`).join('')}</datalist></div>
      <p class="p suave">O Claude monta o artefato a partir dessas notas e avisa em Entregas. Ele nasce <b>vivo</b> e fica só no LifeOS: para mandar a alguém, você publica depois.</p>
    </div>
    <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="an-ok">${svg('sparkle')}Pedir ao Claude</button></div>`);
  const $ = (s) => j.el.querySelector(s), txt = $('#an-txt');
  txt.value = texto; txt.focus();
  const desenharFontes = () => { $('#an-fontes').innerHTML = [...fontes].map((c) => `<span class="mem-pil">${svg(c.endsWith('.csv') ? 'list' : 'file')}${esc(curto(c))}<button data-tira="${atr(c)}" title="Tirar">${svg('x')}</button></span>`).join('') || '<span class="p suave">nenhuma ainda: o Claude procura as que servem</span>'; };
  desenharFontes();
  const juntar = () => { const v = $('#an-nota').value.trim(), a = arquivo(v) || ARQUIVOS.find((x) => curto(x.c).toLowerCase() === v.toLowerCase()); if (!a) return false; fontes.add(a.c); $('#an-nota').value = ''; desenharFontes(); return true; };
  $('#an-nota').addEventListener('change', juntar);
  $('#an-nota').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); if (!juntar()) app.toast('Escolha uma nota da lista.'); } });
  j.el.addEventListener('click', (e) => {
    const x = e.target.closest('[data-ex]'); if (x) { txt.value = x.dataset.ex; txt.focus(); return; }
    const t = e.target.closest('#an-tipo [data-t]'); if (t) { tipo = t.dataset.t; j.el.querySelectorAll('#an-tipo button').forEach((b) => b.classList.toggle('on', b === t)); return; }
    const r0 = e.target.closest('[data-tira]'); if (r0) { fontes.delete(r0.dataset.tira); desenharFontes(); return; }
    if (!e.target.closest('#an-ok')) return;
    const pedido = txt.value.trim();
    if (!pedido && !nota) { txt.focus(); app.toast('Diga em uma frase o que você quer ver.'); return; }
    const titulo = nota && !pedido ? curto(nota) : (pedido.replace(/^(um|uma|o|a)\s+/i, '').split(/\s+/).slice(0, 7).join(' ').replace(/[.,;:]$/, '').replace(/^./, (m) => m.toUpperCase()));
    const doms = [...fontes].map((c) => arquivo(c)?.props?.find((p) => p.k === 'dominio')?.v).filter(Boolean);
    const r = criarArtefato({ titulo, tipo: tipo || adivinharTipo(pedido), fontes: [...fontes], descricao: pedido ? pedido.replace(/^./, (m) => m.toUpperCase()).replace(/([^.])$/, '$1.') : '',
      gerador: nota ? { kind: 'nota', c: nota } : { kind: 'pedido', texto: pedido }, dominio: doms[0] || null });
    j.fechar(); document.dispatchEvent(new CustomEvent('lifeos:feito', { detail: 'pedir' }));
    app.toast('O Claude está montando o artefato. Aviso quando estiver pronto.'); app.ir('entregas/' + r.id);
  });
}
function escolherNota(app, titulo, feito, filtro = () => true) {
  const { svg, esc } = app;
  const j = app.janela(`<div class="janela-cab">${svg('link')}${esc(titulo)}</div>
    <div class="janela-corpo"><input class="entrada" id="ae-n" list="ae-l" placeholder="Comece a digitar o nome da nota" autocomplete="off">
      <datalist id="ae-l">${ARQUIVOS.filter((a) => a.c.endsWith('.md') && filtro(a)).map((a) => `<option value="${atr(a.c)}">`).join('')}</datalist></div>
    <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="ae-ok">Escolher</button></div>`);
  const inp = j.el.querySelector('#ae-n'); inp.focus();
  const ok = () => { const v = inp.value.trim(), a = arquivo(v) || ARQUIVOS.find((x) => curto(x.c).toLowerCase() === v.toLowerCase()); if (!a) { inp.focus(); app.toast('Escolha uma nota da lista.'); return; } j.fechar(); feito(a.c); };
  j.el.querySelector('#ae-ok').addEventListener('click', ok);
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') ok(); });
}
function baixar(nome, html) {
  const u = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
  const a = Object.assign(document.createElement('a'), { href: u, download: nome });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000);
}

/** Um artefato dentro de uma nota (![[artefatos/…]]): a caixa com o artefato rodando, e o link para a página dele. */
export const embutidoHtml = (a, svg) => `<div class="mem-embutida art"><a class="mem-embutida-cab" href="#/memoria/${atr(a.nota)}">${svg(TIPOS_ART[a.tipo][1])}${esc0(a.titulo)}<span class="art-chip ${a.modo}">${MODOS[a.modo][0]}</span></a><iframe class="art-frame mini" data-art="${atr(a.id)}" title="${atr(a.titulo)}"></iframe></div>`;

// ------------------------------------------------------------------ dentro da Memória
export function artefatosDoCofre(ctx) {
  const { app, svg, esc, ha, secao, E, redesenhar } = ctx;
  E.art ||= { f: 'tudo', tipo: '', ver: {}, cheia: false };
  const nascer = [
    ['sparkle', 'Pelo chat flutuante', 'Aperte / e escreva o que quer ver. No + do chat, escolha "Artefato".'],
    ['file', 'De uma nota', 'Na nota, Pedir ao Claude → Transformar em artefato.'],
    ['list', 'De uma tabela', 'Numa pasta, Virar gráfico: uma coluna das notas vira barras.'],
    ['zap', 'De uma skill', ponte.ligada ? 'Uma skill ou uma rotina (o /check-financas, por exemplo) mantém os seus vivos.' : 'O /check-financas e a Vigia de passagens mantêm os deles vivos.'],
  ];
  const chips = (a, link = true) => {
    const p = publicando(a), aj = ajustando(a);
    return `<span class="art-chip ${a.modo}" title="${atr(MODOS[a.modo][1])}">${a.modo === 'vivo' ? '<i class="art-ponto"></i>' : svg('pausa')}${MODOS[a.modo][0]}${a.modo === 'retrato' && a.retratoEm ? ' de ' + dataCurta(a.retratoEm) : ''}</span>
      <span class="art-chip" title="Versão atual">v${ultima(a).n}</span>
      ${a.compartilhado ? `<span class="art-chip comp" title="Link ativo: ${atr(a.compartilhado.link)}">${svg('globe')}com ${esc(a.compartilhado.com)}</span>` : ''}
      ${p ? (link ? `<a class="art-chip esp" href="#/aprovacoes/${p.id}" title="A publicação espera o seu ok">${svg('relc')}esperando o seu ok</a>` : `<span class="art-chip esp">${svg('relc')}esperando o seu ok</span>`) : ''}
      ${aj ? `<span class="art-chip esp">${svg('giro', 'gira')}fazendo a v${ultima(a).n + 1}</span>` : ''}`;
  };
  const naLente = (a) => !loja.lente || a.dominio === loja.lente;
  const FILTROS = [['tudo', 'Tudo', () => true], ['fixados', 'Fixados', (a) => a.fixado], ['vivos', 'Vivos', (a) => a.modo === 'vivo'], ['retratos', 'Retratos', (a) => a.modo === 'retrato'], ['comp', 'Compartilhados', (a) => !!a.compartilhado || !!publicando(a)]];

  // ---------------------------------------------------------------- galeria
  function galeria() {
    const base = artefatos().filter(naLente), f = FILTROS.find((x) => x[0] === E.art.f) || FILTROS[0];
    const lista = base.filter(f[2]).filter((a) => !E.art.tipo || a.tipo === E.art.tipo);
    const tipos = [...new Set(base.map((a) => a.tipo))];
    return `<article class="mem-folha larga art-galeria">
      <header class="mem-pasta-cab">${svg('board')}<div><h1 class="mem-titulo">Artefatos</h1><p class="suave">Objetos prontos feitos das suas notas: páginas, gráficos, calculadoras. Os vivos leem as notas toda vez que abrem; os retratos ficam congelados. São os únicos que podem sair do LifeOS, e só com o seu ok.</p></div>
        <button class="btn pri" id="art-novo" data-tour="mem.art-novo">${svg('plus')}Novo artefato</button></header>
      ${loja.lente ? `<div class="mem-lente" data-tour="mem.lente-galeria">vendo só ${pilulaDominio(loja.lente)}<button class="btn p nu" data-lente="${atr(loja.lente)}">ver tudo</button></div>` : ''}
      <div class="art-filtros" data-tour="mem.art-filtros"><div class="seg" id="art-f" data-tour="mem.art-f">${FILTROS.map(([k, n, fn]) => { const q = base.filter(fn).length; return `<button class="${E.art.f === k ? 'on' : ''}" data-art-f="${k}">${n}<sup class="pot ${q ? '' : 'zero'}">${q}</sup></button>`; }).join('')}</div>
        <div class="seg direita" id="art-t" data-tour="mem.art-t"><button class="${E.art.tipo ? '' : 'on'}" data-art-t="" title="Todas as formas">${svg('grid')}</button>${tipos.map((t) => `<button class="${E.art.tipo === t ? 'on' : ''}" data-art-t="${t}" title="${TIPOS_ART[t][0]}">${svg(TIPOS_ART[t][1])}</button>`).join('')}</div></div>
      <div class="art-grade" data-tour="mem.art-galeria">${lista.map((a) => `<a class="art-card" href="#/memoria/${atr(a.nota)}" data-nota="${atr(a.nota)}" data-tour="mem.art-card">
          <div class="art-thumb" data-art-mini="${atr(a.id)}"></div>
          <div class="art-card-pe"><b>${svg(TIPOS_ART[a.tipo][1])}<span>${esc(a.titulo)}</span></b>
            <div class="art-card-meta">${chips(a, false)}<span class="suave">${dataCurta(ultima(a).quando)}</span></div></div>
          <button class="btn-ic nu art-fixa ${a.fixado ? 'on' : ''}" data-art-fixa="${atr(a.id)}" title="${a.fixado ? 'Tirar dos fixados' : 'Fixar no topo da galeria'}">${svg('pin')}</button></a>`).join('')
        || `<div class="vazio">${svg('board')}<h3>Nenhum artefato aqui</h3><p>${E.art.f === 'comp' ? 'Nada seu saiu do LifeOS.' : 'Mude o filtro ou faça um novo.'}</p></div>`}</div>
      <section class="art-nascer" data-tour="mem.art-nascer"><div class="mem-secao-cab">${svg('sprout')}<h2>Como nasce um artefato</h2><span class="suave p">sempre a partir das notas</span></div>
        <div class="art-nascer-g">${nascer.map(([ic, t, d]) => `<div>${svg(ic)}<b>${t}</b><span class="p suave">${d}</span></div>`).join('')}</div></section>
    </article>`;
  }

  // ---------------------------------------------------------------- a página de um artefato
  const verDe = (a) => { const v = E.art.ver[a.id]; return v && v !== ultima(a).n && a.versoes.some((x) => x.n === v) ? v : null; };
  function pagina(arq, md) {
    const a = artefatoDaNota(arq.c), ver = verDe(a), vx = ver ? a.versoes.find((x) => x.n === ver) : null;
    carregarDetalhe(a); // com a ponte, o corpo de verdade da nota companheira (a página redesenha quando chega)
    const corpoNota = conteudo(arq, loja).replace(/^#[^\n]*\n+/, '').replace(/^[^\n#][^\n]*\n+/, ''); // sem o título e a descrição, que já estão no topo
    return `<article class="mem-folha larga art-pag">
      <header class="art-cab" data-tour="mem.art-cab"><span class="rotulo art-tipo">${svg(TIPOS_ART[a.tipo][1])}${TIPOS_ART[a.tipo][0]}</span>${chips(a)}${a.dominio ? pilulaDominio(a.dominio, { lente: true }) : ''}
        <h1 class="mem-titulo">${esc(a.titulo)}</h1><p class="suave">${esc(a.descricao)}</p></header>
      <div class="art-palco ${E.art.cheia ? 'cheia' : ''}" id="art-palco" data-tour="mem.art-palco">
        <div class="art-palco-barra"><div class="seg art-versoes" id="art-vers" data-tour="mem.art-versoes" title="Versões">${a.versoes.slice(-5).map((x) => `<button class="${(ver || ultima(a).n) === x.n ? 'on' : ''}" data-art-ver="${x.n}" title="v${x.n} · ${atr(x.nota)}">v${x.n}</button>`).join('')}</div>
          <span class="suave p art-palco-nota">${vx ? `vendo a v${vx.n}, de ${dataCurta(vx.quando)} · a atual é a v${ultima(a).n}` : `${esc(ultima(a).nota)} · ${dataCurta(ultima(a).quando)}`}</span>
          <button class="btn-ic nu direita" id="art-cheia" data-tour="mem.art-cheia" title="${E.art.cheia ? 'Sair da tela cheia (Esc)' : 'Tela cheia'}">${svg(E.art.cheia ? 'minus' : 'monitor')}</button></div>
        <iframe class="art-frame" data-art="${atr(a.id)}" ${ver ? `data-ver="${ver}"` : ''} title="${atr(a.titulo)}"></iframe>
        ${vx ? `<div class="art-velha" data-tour="mem.art-velha">${svg('clock')}Esta é uma versão antiga. <button class="btn p" data-art-ver="${ultima(a).n}">Voltar para a atual</button></div>` : ''}
      </div>
      <section class="mem-props" id="mem-props" data-tour="mem.props"></section>
      <div class="mem-md art-nota" id="mem-md" data-tour="mem.art-nota">${md(corpoNota)}</div>
    </article>`;
  }
  function barra(arq) {
    const a = artefatoDaNota(arq.c), p = publicando(a), aj = ajustando(a);
    return `<div class="mem-barra-acoes" data-tour="mem.art-acoes">
      <button class="btn p" id="art-ajuste" data-tour="mem.art-ajuste" ${aj ? 'disabled' : ''}>${svg('pencil')}<span class="mem-so-g">Pedir ajuste</span></button>
      <button class="btn p" id="art-modo" data-tour="mem.art-modo" title="${a.modo === 'vivo' ? 'Congelar como retrato: não muda mais quando as notas mudarem' : 'Voltar a ser vivo: relê as notas e vira uma versão nova'}">${svg(a.modo === 'vivo' ? 'pausa' : 'refresh')}<span class="mem-so-g">${a.modo === 'vivo' ? 'Congelar' : 'Atualizar'}</span></button>
      ${a.compartilhado ? `<button class="btn p ok" id="art-comp" data-tour="mem.art-publicar">${svg('globe')}<span class="mem-so-g">Compartilhado</span></button>`
        : p ? `<a class="btn p" data-tour="mem.art-publicar" href="#/aprovacoes/${p.id}">${svg('relc')}<span class="mem-so-g">Esperando o seu ok</span></a>`
          : `<button class="btn p pri" id="art-publicar" data-tour="mem.art-publicar">${svg('globe')}<span class="mem-so-g">Publicar</span></button>`}
      <button class="btn-ic nu" id="art-exportar" data-tour="mem.art-exportar" title="Exportar">${svg('fileup')}</button>
      <button class="btn-ic nu" id="art-mais" data-tour="mem.art-mais" title="Mais">${svg('dots')}</button></div>`;
  }

  // ---------------------------------------------------------------- painéis da direita e status
  function dir(arq) {
    if (!arq) { // a galeria
      const todos = ARTEFATOS, por = {}; todos.forEach((a) => { por[a.tipo] = (por[a.tipo] || 0) + 1; });
      const comp = todos.filter((a) => a.compartilhado);
      return `<div class="mem-dir-cab">${svg('board')}<span>Artefatos</span></div>`
        + secao('art-g-tipos', 'grid', 'Por forma', todos.length, `<div class="mem-lista-p">${Object.entries(por).map(([t, n]) => `<button data-art-t="${t}">${svg(TIPOS_ART[t][1])}<span>${TIPOS_ART[t][0]}</span><small>${n}</small></button>`).join('')}</div>`)
        + secao('art-g-comp', 'globe', 'Fora do LifeOS', comp.length, comp.length ? `<div class="mem-lista-p">${comp.map((a) => `<a href="#/memoria/${atr(a.nota)}">${svg('globe')}<span>${esc(a.titulo)}</span><small>${esc(a.compartilhado.com)}</small></a>`).join('')}</div>` : '<p class="mem-dica">Nenhum artefato saiu do LifeOS.</p>')
        + secao('art-g-regra', 'shield', 'A regra', null, `<p class="suave">Ver, ajustar e congelar é livre. <b>Publicar</b> é agir fora do LifeOS: o Claude faz a revisão de privacidade e para em <a href="#/aprovacoes">Aprovações</a>. O que sai é sempre um retrato, e você pode revogar o link.</p>`)
        + secao('art-g-app', 'apps', 'Quando vira app', null, `<p class="suave">Um artefato que você abre toda semana, feito de notas que se repetem no mesmo formato, pode virar app: uma tela permanente, com uma skill que mantém as notas em dia.</p>`);
    }
    const a = artefatoDaNota(arq.c), c = a.compartilhado, p = publicando(a), onde = incorporadoEm(a);
    return `<div class="mem-dir-cab">${svg(TIPOS_ART[a.tipo][1])}<span>${esc(a.titulo)}</span></div>`
      + secao('art-fontes', 'link', 'Feito de', a.fontes.length, `<div class="mem-lista-p">${a.fontes.map((f) => `<a class="${arquivo(f) ? '' : 'falta'}" href="#/memoria/${atr(f.replace(/\/$/, ''))}" data-nota="${atr(f)}">${svg(f.endsWith('/') ? 'pasta' : f.endsWith('.csv') ? 'list' : 'file')}<span>${esc(/^\d{4}-/.test(curto(f)) ? f.replace(/\.md$/, '') : curto(f))}</span></a>`).join('') || '<p class="mem-dica">Do seu pedido, sem nota de origem.</p>'}</div>
          <p class="mem-dica">${a.modo === 'vivo' ? 'Vivo: quando uma destas notas muda, o artefato muda junto.' : `Retrato de ${dataCurta(a.retratoEm)}: as notas podem mudar, ele não.`}</p>`)
      + secao('art-versoes', 'branch', 'Versões', a.versoes.length, `<div class="mem-hist">${[...a.versoes].reverse().map((x) => `<button data-art-ver="${x.n}" class="${(verDe(a) || ultima(a).n) === x.n ? 'on' : ''}"><span>v${x.n} · ${esc(x.nota)}</span><small>${x.autor === 'c' ? 'Claude' : 'você'} · ${dataCurta(x.quando)}${x === ultima(a) ? ' · atual' : ''}</small></button>`).join('')}</div>`)
      + secao('art-comp', 'globe', 'Compartilhamento', null, (c ? `<div class="art-link"><code>${esc(c.link)}</code><button class="btn-ic nu" data-art-copia title="Copiar o link">${svg('copy')}</button></div>
          <dl class="pares"><dt>com</dt><dd>${esc(c.com)}</dd><dt>desde</dt><dd>${dataCurta(c.desde)}</dd><dt>saiu como</dt><dd>retrato da v${c.versao}</dd><dt>visitas</dt><dd>${c.vistas}</dd><dt>validade</dt><dd>${esc(c.expira || 'sem prazo')}</dd></dl>
          <div class="linha-flex"><button class="btn p" data-art-publico>${svg('olho')}Ver como sai</button><button class="btn p perigo" data-art-revoga>${svg('x')}Revogar o link</button></div>`
        : p ? `<p class="suave">A publicação para <b>${esc(p.publicarCom || 'quem tiver o link')}</b> espera o seu ok.</p><a class="btn p pri" href="#/aprovacoes/${p.id}">${svg('inbox')}Revisar em Aprovações</a>`
          : `<p class="suave">Fica só no LifeOS. Publicar cria um link só de leitura, depois do seu ok em Aprovações.</p><button class="btn p" data-art-publico>${svg('olho')}Ver como sairia</button>`)
        + (a.historico.length ? `<div class="mem-hist" style="margin-top:8px">${[...a.historico].reverse().map((h) => `<div class="mem-hist-i"><button><span>${esc(h.txt)}</span><small>${dataCurta(h.quando)}</small></button></div>`).join('')}</div>` : ''))
      + secao('art-onde', 'at', 'Aparece em', onde.length, `<div class="mem-lista-p">${onde.map((c2) => `<a href="#/memoria/${atr(c2)}" data-nota="${atr(c2)}">${svg('file')}<span>${esc(curto(c2))}</span></a>`).join('') || '<p class="mem-dica">Nenhuma nota incorpora este artefato. Em Mais → Incorporar numa nota.</p>'}</div>`);
  }
  function status(arq) {
    if (!arq) { const t = ARTEFATOS; return `<span>${pl(t.length, 'artefato', 'artefatos')}</span><span>${t.filter((a) => a.modo === 'vivo').length} vivos</span><span>${pl(t.filter((a) => a.compartilhado).length, 'compartilhado', 'compartilhados')}</span><span class="direita mem-status-quem">~/lifeos/artefatos</span>`; }
    const a = artefatoDaNota(arq.c), u = ultima(a);
    return `<span>v${u.n}</span><span>${MODOS[a.modo][0].toLowerCase()}</span><span>${pl(a.fontes.length, 'nota de origem', 'notas de origem')}</span><span class="direita mem-status-quem">v${u.n} por ${u.autor === 'c' ? 'Claude' : 'você'} ${ha(u.quando)}</span>`;
  }
  // o que, mudando, pede redesenho (uma versão nova, uma publicação andando)
  const assinatura = (arq) => { const a = arq ? artefatoDaNota(arq.c) : null; const xs = a ? [a] : ARTEFATOS; return xs.map((x) => [x.id, ultima(x).n, x.modo, !!x.compartilhado, publicando(x)?.estado || '', ajustando(x) ? 1 : 0, x.fixado ? 1 : 0, a ? (typeof x.corpo === 'string' ? x.corpo.length : -1) : ''].join(':')).join() + (a ? '' : ':' + ARTEFATOS.length); };

  // ---------------------------------------------------------------- janelas
  function janelaAjuste(a) {
    const j = app.janela(`<div class="janela-cab">${svg('pencil')}Pedir ajuste em ${esc(a.titulo)}</div>
      <div class="janela-corpo pilha"><textarea class="entrada" id="aj-t" rows="3" placeholder="Diga o que mudar: mostrar outubro também, letras maiores, tirar a tabela…"></textarea>
        <p class="p suave">Vira a v${ultima(a).n + 1}. A v${ultima(a).n} continua guardada e você pode voltar a ela quando quiser.</p></div>
      <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="aj-ok">${svg('sparkle')}Pedir ao Claude</button></div>`);
    const t = j.el.querySelector('#aj-t'); t.focus();
    j.el.querySelector('#aj-ok').addEventListener('click', () => { const v = t.value.trim(); if (!v) { t.focus(); return; }
      pedirAjuste(a, v); j.fechar(); app.toast(`O Claude está fazendo a v${ultima(a).n + 1}. Aviso quando estiver pronta.`); redesenhar.tudo(); });
  }
  function janelaPublicar(a) {
    const j = app.janela(`<div class="janela-cab">${svg('globe')}Publicar ${esc(a.titulo)}</div>
      <div class="janela-corpo pilha">
        <label class="pilha"><span class="neg">Para quem</span><input class="entrada" id="pb-com" placeholder="Ex.: Ana, a família, o cliente" value="${ponte.ligada ? '' : a.dominio === 'trabalho' ? 'Atlas Engenharia' : 'Ana'}"></label>
        <label class="pilha"><span class="neg">Por quanto tempo</span><select class="entrada" id="pb-ate"><option value="7 dias">7 dias</option><option value="30 dias" selected>30 dias</option><option value="">sem prazo</option></select></label>
        <ol class="art-passos"><li>O Claude faz a <b>revisão de privacidade</b>: tira caminhos de notas, preços e nomes que não são o assunto.</li><li>Gera um <b>retrato</b>: o link não lê mais as suas notas.</li><li>Para em <b>Aprovações</b> com a prévia exata do que vai sair. Nada sai sem o seu ok.</li></ol>
      </div>
      <div class="janela-pe"><button class="btn" data-fechar>Cancelar</button><button class="btn pri" id="pb-ok">${svg('shield')}Preparar para publicar</button></div>`);
    j.el.querySelector('#pb-ok').addEventListener('click', () => {
      const com = j.el.querySelector('#pb-com').value.trim() || 'quem tiver o link', ate = j.el.querySelector('#pb-ate').value || null;
      const r = publicar(a, { com, expira: ate }); j.fechar();
      app.toast('O Claude está revisando a privacidade. A prévia chega em Aprovações.'); app.ir('entregas/' + r.id);
    });
  }
  function verComoSai(a) {
    app.janela(`<div class="janela-cab">${svg('olho')}Como ${esc(a.titulo)} sai do LifeOS<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
      <div class="janela-corpo"><p class="p suave" style="margin-bottom:10px">${a.ponte && !(a.publicos || []).length && !a.esperando ? 'Ainda sem a revisão de privacidade: esta é a versão de hoje. Ao publicar, o Claude tira caminhos de notas, preços e nomes que não são o assunto, e a prévia exata chega em Aprovações.' : 'Retrato revisado: sem os caminhos das notas e sem o que a revisão de privacidade tira. É isto que quem tiver o link vê.'}</p>
        <iframe class="art-frame publico" data-art="${atr(a.id)}" data-publico="1" title="Versão pública"></iframe></div>`, { classe: 'art-janela' });
  }

  // ---------------------------------------------------------------- cliques (devolve true se tratou)
  function clique(e, arq) {
    const alvo = (s) => e.target.closest(s);
    const a = arq ? artefatoDaNota(arq.c) : null;
    let x;
    if ((x = alvo('[data-art-fixa]'))) { e.preventDefault(); e.stopPropagation(); const on = fixar(artefato(x.dataset.artFixa)); app.toast(on ? 'Fixado no topo da galeria.' : 'Saiu dos fixados.'); redesenhar.centro(); return true; }
    if ((x = alvo('[data-art-f]'))) { E.art.f = x.dataset.artF; redesenhar.centro(); return true; }
    if ((x = alvo('[data-art-t]'))) { E.art.tipo = E.art.tipo === x.dataset.artT ? '' : x.dataset.artT; redesenhar.centro(); return true; }
    if (alvo('#art-novo')) { novoArtefato(app); return true; }
    if (!a) return false;
    if ((x = alvo('[data-art-ver]'))) { E.art.ver[a.id] = +x.dataset.artVer; redesenhar.centro(); redesenhar.dir(); return true; }
    if (alvo('#art-cheia')) { E.art.cheia = !E.art.cheia; document.getElementById('art-palco')?.classList.toggle('cheia', E.art.cheia); const b = document.getElementById('art-cheia'); if (b) { b.innerHTML = svg(E.art.cheia ? 'minus' : 'monitor'); b.title = E.art.cheia ? 'Sair da tela cheia (Esc)' : 'Tela cheia'; } return true; }
    if (alvo('#art-ajuste')) { janelaAjuste(a); return true; }
    if (alvo('#art-modo')) { app.toast(alternarModo(a)); E.art.ver[a.id] = null; redesenhar.tudo(); return true; }
    if (alvo('#art-publicar')) { janelaPublicar(a); return true; }
    if (alvo('[data-art-publico]')) { verComoSai(a); return true; }
    if (alvo('[data-art-copia]')) { navigator.clipboard?.writeText(a.compartilhado.url || 'https://' + a.compartilhado.link).catch(() => {}); app.toast(`Link copiado: <code>${esc(a.compartilhado.link)}</code>`); return true; }
    if (alvo('[data-art-revoga]')) { revogar(a); app.toast('Link revogado. Quem tinha o link não vê mais nada.'); redesenhar.tudo(); return true; }
    if ((x = alvo('#art-comp'))) {
      const m = app.menu(x, `<h4>${esc(a.compartilhado.link)}</h4><button data-m="copia">${svg('copy')}Copiar o link</button><button data-m="ver">${svg('olho')}Ver como sai</button><hr><button data-m="revoga">${svg('x')}Revogar o link</button>`);
      m?.addEventListener('click', (ev) => { const b = ev.target.closest('[data-m]'); if (!b) return;
        if (b.dataset.m === 'copia') { navigator.clipboard?.writeText(a.compartilhado.url || 'https://' + a.compartilhado.link).catch(() => {}); app.toast('Link copiado.'); }
        else if (b.dataset.m === 'ver') verComoSai(a); else { revogar(a); app.toast('Link revogado. Quem tinha o link não vê mais nada.'); redesenhar.tudo(); } });
      return true;
    }
    if ((x = alvo('#art-exportar'))) {
      const m = app.menu(x, `<h4>Exportar</h4><button data-m="pub">${svg('shield')}Baixar o retrato revisado<small class="suave">um .html, sem as fontes</small></button><button data-m="priv">${svg('fileup')}Baixar como está<small class="suave">com os caminhos das notas, para você</small></button>`);
      m?.addEventListener('click', (ev) => { const b = ev.target.closest('[data-m]'); if (!b) return; const pub = b.dataset.m === 'pub';
        if (a.ponte) { // POST /api/artefatos/:slug/exportar: o retrato com as notas embutidas, ou o revisado que a ponte gravou ao publicar
          exportarDaPonte(a, { revisado: pub }).then((r) => { baixar(r.nome, r.html); app.toast(`Baixado: <code>${esc(r.nome)}</code>. O arquivo é seu: abre em qualquer navegador.`); },
            (err) => app.toast(esc(err.message), 7000, { erro: true }));
          return;
        }
        baixar(`${a.id}-v${ultima(a).n}${pub ? '' : '-completo'}.html`, docDe(a, { tema: tema(), publico: pub })); app.toast(`Baixado: <code>${esc(a.id)}-v${ultima(a).n}${pub ? '' : '-completo'}.html</code>. O arquivo é seu: abre em qualquer navegador.`); });
      return true;
    }
    if ((x = alvo('#art-mais'))) {
      const m = app.menu(x, `<h4>${esc(a.titulo)}</h4>
        <button data-m="incorporar">${svg('link')}Incorporar numa nota</button><button data-m="app">${svg('apps')}Promover a app</button>
        <button data-m="fixar">${svg('pin')}${a.fixado ? 'Tirar dos fixados' : 'Fixar na galeria'}</button>${ponte.ligada ? `<button data-m="widget">${svg('grid')}${ehWidget(a) ? 'Tirar do Início' : 'Virar widget no Início'}</button>` : ''}<hr>
        <button data-m="editar">${svg('pencil')}Editar a nota companheira<kbd>Ctrl E</kbd></button><a href="#/memoria/historico/${atr(a.nota)}">${svg('clock')}Histórico</a><a href="#/memoria/artefatos">${svg('board')}A galeria</a>`);
      m?.addEventListener('click', (ev) => { const b = ev.target.closest('[data-m]'); if (!b) return;
        if (b.dataset.m === 'incorporar') escolherNota(app, 'Incorporar em qual nota?', (c) => { if (incorporar(a, c)) { app.toast(`Incorporado em <a href="#/memoria/${atr(c)}">${esc(curto(c))}</a>: o artefato aparece dentro da nota.`); redesenhar.tudo(); } else app.toast('Essa nota já mostra este artefato.'); }, (n) => !n.c.startsWith('artefatos/') && !n.c.endsWith('CLAUDE.md'));
        else if (b.dataset.m === 'app') import('./apps-novos.js').then((mod) => mod.novoAppPeloChat(app, pedidoDeApp(a))); // a entrevista do /spec-plan, a partir do artefato
        else if (b.dataset.m === 'fixar') { app.toast(fixar(a) ? 'Fixado no topo da galeria.' : 'Saiu dos fixados.'); }
        else if (b.dataset.m === 'widget') alternarWidget(a).then((fica) => app.toast(fica ? 'Virou widget no <a href="#/">Início</a>: ele aparece rodando lá.' : 'Saiu do Início.'));
        else ctx.editar(); });
      return true;
    }
    return false;
  }
  const tecla = (e) => { if (e.key === 'Escape' && E.art.cheia) { E.art.cheia = false; document.getElementById('art-palco')?.classList.remove('cheia'); } };
  addEventListener('keydown', tecla);
  return { galeria, pagina, barra, dir, status, assinatura, clique, ehArtefato: (arq) => !!(arq && artefatoDaNota(arq.c)), artefatoDaNota, parar: () => removeEventListener('keydown', tecla),
  };
}
