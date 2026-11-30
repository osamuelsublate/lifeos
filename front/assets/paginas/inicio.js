// Início: a sua tela de widgets. Cada parte do LifeOS e cada app tem um widget; você arrasta pelo topo, puxa as bordas
// (direita, esquerda, de baixo e os cantos) para mudar o tamanho e escolhe quais ficam (Widgets). O arranjo é guardado neste navegador
// e, com a ponte, também nas preferências do cofre (`.lifeos/preferencias.json`), para valer em outro navegador.
// Computador: 12 colunas · tablet: 6 · celular: uma coluna, na ordem do arranjo (Subir e Descer no menu do widget).
import { dominio, pilulaDominio } from '../dados/dominios.js';
import { lerPassos, catalogo, widget, arranjo, arrumar, salvar, completar, tirar, por, restaurar, sincronizarArranjo, COLS, colide } from './_widgets.js';
import * as I from '../clientes/inicio.js';

const LINHA = 76, VAO = 12;
// as bordas que mudam o tamanho, como numa janela: direita e esquerda (largura), de baixo (altura) e os cantos de baixo (as duas)
const BORDAS = [['e', 'Arraste para alargar ou estreitar'], ['w', 'Arraste para alargar ou estreitar'], ['s', 'Arraste para mudar a altura'], ['se', 'Arraste para mudar o tamanho'], ['sw', 'Arraste para mudar o tamanho']];
const tamDe = (w, h) => (h <= 2 || w <= 2 ? 'p' : w >= 6 && h >= 4 ? 'g' : 'm');

function render(el, app) {
  const { loja, svg, esc } = app;
  sincronizarArranjo(); completar();
  el.innerHTML = `
    <section class="heroi" data-tour="inicio.heroi">
      <div data-tour="inicio.status"><h1 id="ini-ola">${I.LIGADA ? I.saudacao() : 'Bom dia'}</h1><p class="suave" id="ini-status"></p></div>
      <div class="acoes">
        <button class="btn" id="ini-widgets" data-tour="inicio.personalizar" title="Escolher os widgets do Início">${svg('dash')}Widgets</button>
        <button class="btn some-p" data-pedir="/planejar-semana" data-tour="inicio.planejar">${svg('calendar')}Planejar a semana</button>
        <button class="btn pri" data-pedir="" data-tour="inicio.pedir">${svg('sparkle')}Pedir ao Claude</button>
      </div>
    </section>
    <div class="wgrade" id="wgrade" data-tour="inicio.grade"></div>`;
  const grade = el.querySelector('#wgrade');
  const vivos = new Map(); // id → { no, ctx, parar }

  // ---------------------------------------------------------------- colunas conforme a largura
  const modo = () => (matchMedia('(max-width: 760px)').matches ? 1 : grade.clientWidth < 1000 ? 6 : COLS); // uma coluna no mesmo ponto em que o CSS tira as alças e as bordas
  // no tablet o arranjo de 12 colunas é desenhado pela metade; mexer lá grava de volta em 12. No celular, uma coluna.
  const vista = () => {
    const c = modo(); if (c === COLS) return arranjo.itens;
    if (c === 1) { let y = 0; return [...arranjo.itens].sort((a, b) => a.y - b.y || a.x - b.x).map((it) => { const v = { ref: it, id: it.id, x: 0, y, w: 1, h: it.h }; y += it.h; return v; }); }
    const v = arranjo.itens.map((it) => ({ ref: it, id: it.id, x: Math.floor(it.x / 2), y: it.y, w: Math.max(2, Math.round(it.w / 2)), h: it.h })); arrumar(v, null, 6); return v;
  };
  const posicionar = (no, it) => { no.style.gridColumn = `${it.x + 1} / span ${it.w}`; no.style.gridRow = `${it.y + 1} / span ${it.h}`; no.style.order = String(it.y * 100 + it.x); no.style.setProperty('--h', it.h); };

  // ---------------------------------------------------------------- um widget
  function montar(it) {
    const w = widget(it.id); if (!w) return null;
    const no = document.createElement('section');
    no.className = 'wd'; no.dataset.w = it.id;
    if (w.tour) no.dataset.tour = w.tour;
    no.innerHTML = `<header class="wd-cab" data-tour="inicio.mover"><button class="wd-alca" title="Arraste para mudar de lugar (ou use as setas; Shift + setas muda o tamanho)" aria-label="Mover ${esc(w.nome)}">${svg('grid')}</button>
        ${svg(w.ic, 'wd-ic')}<a class="wd-nome" data-tour="inicio.nome" href="#/${w.rota}" title="Abrir ${esc(w.curto || w.nome)}">${esc(w.nome)}</a>${it.novo ? '<span class="rotulo marca">novo</span>' : ''}
        ${w.de === 'app' ? '<span class="wd-de" title="Um app seu">app</span>' : w.de === 'artefato' ? '<span class="wd-de" title="Um artefato: vivo, lê as notas">artefato</span>' : ''}
        <span class="wd-conta" hidden></span><button class="btn-ic nu wd-menu" id="wdm-${esc(it.id.replace(/[^\w-]/g, '-'))}" data-tour="inicio.menu" title="Abrir e tirar do Início">${svg('dots')}</button></header>
      <div class="wd-corpo"></div>${BORDAS.map(([l, t]) => `<span class="wd-borda ${l}" data-lado="${l}"${l === 'se' ? ' data-tour="inicio.tamanho"' : ''} title="${t}" aria-hidden="true"></span>`).join('')}`;
    return no;
  }
  const largura = (it) => it.w * (modo() === COLS ? 1 : modo() === 6 ? 2 : 4);
  function desenharCorpo(id, forcar = false) {
    const v = vivos.get(id); if (!v) return;
    const w = widget(id), it = vista().find((x) => x.id === id); if (!w || !it) return;
    const ctx = { app, w: largura(it), h: it.h }; ctx.t = modo() === 1 ? 'm' : tamDe(ctx.w, ctx.h);
    if (!forcar && v.ctx && v.ctx.t === ctx.t && v.ctx.w === ctx.w && v.ctx.h === ctx.h) return;
    v.parar?.(); v.ctx = ctx;
    v.no.classList.remove('t-p', 't-m', 't-g'); v.no.classList.add('t-' + ctx.t);
    const c = v.no.querySelector('.wd-corpo'); c.innerHTML = w.html(ctx);
    w.atualizar?.(c, ctx); v.parar = w.ligar?.(c, ctx) || null;
    contar(id);
  }
  const contar = (id) => { const v = vivos.get(id), n = widget(id)?.conta?.(), s = v?.no.querySelector('.wd-conta'); if (s) { s.hidden = !n; s.textContent = n || ''; } };
  function aplicar({ corpos = true } = {}) {
    const ids = new Set(arranjo.itens.map((x) => x.id));
    for (const [id, v] of vivos) if (!ids.has(id)) { v.parar?.(); v.no.remove(); vivos.delete(id); }
    const vs = vista();
    for (const it of vs) {
      let v = vivos.get(it.id);
      if (!v) { const no = montar(it.ref || it); if (!no) continue; grade.append(no); v = { no, ctx: null, parar: null }; vivos.set(it.id, v); }
      if (!v.no.classList.contains('arrastando')) posicionar(v.no, it);
      v.no.querySelector('.wd-cab .rotulo.marca')?.toggleAttribute('hidden', !(it.ref || it).novo);
    }
    grade.style.setProperty('--cols', modo());
    if (corpos) for (const it of vs) desenharCorpo(it.id);
  }
  // FLIP: os vizinhos deslizam até o lugar novo em vez de pular
  function comAnimacao(fn) {
    const antes = new Map([...vivos].map(([id, v]) => [id, v.no.getBoundingClientRect()]));
    fn();
    for (const [id, v] of vivos) { const a = antes.get(id); if (!a || v.no.classList.contains('arrastando')) continue;
      const d = v.no.getBoundingClientRect(), dx = a.left - d.left, dy = a.top - d.top; if (Math.abs(dx) < 1 && Math.abs(dy) < 1) continue;
      v.no.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], { duration: 180, easing: 'cubic-bezier(.2,.7,.3,1)' }); }
  }

  // ---------------------------------------------------------------- arrastar e redimensionar
  const medida = () => { const r = grade.getBoundingClientRect(), c = modo(); return { r, c, cw: (r.width - VAO * (c - 1)) / c }; };
  const refDe = (id) => arranjo.itens.find((x) => x.id === id);
  // grava o que mudou na vista de 6 colunas de volta no arranjo de 12
  const gravarVista = (vs) => { for (const v of vs) { v.ref.x = v.x * 2; v.ref.w = Math.min(COLS, v.w * 2); v.ref.y = v.y; v.ref.h = v.h; } arrumar(arranjo.itens); };
  let gesto = null;
  // "fixed" pode ser relativo a um ancestral com transform (a entrada da página): mede a diferença e compensa
  const corrigir = (g) => { const r2 = g.no.getBoundingClientRect(); g.ox = r2.left - g.r.left; g.oy = r2.top - g.r.top;
    g.no.style.left = g.r.left - g.ox + 'px'; g.no.style.top = g.r.top - g.oy + 'px'; };
  grade.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || modo() === 1) return;
    const no = e.target.closest('.wd'); if (!no) return;
    const borda = e.target.closest('.wd-borda'), cab = e.target.closest('.wd-cab');
    if (!borda && (!cab || e.target.closest('a, .wd-menu, input'))) return;
    const id = no.dataset.w, vs = modo() === COLS ? null : vista(), it = vs ? vs.find((x) => x.id === id) : refDe(id);
    const r = no.getBoundingClientRect();
    gesto = { tipo: borda ? 'tamanho' : 'mover', lado: borda?.dataset.lado || '', fim: it.x + it.w, id, no, it, vs, x0: e.clientX, y0: e.clientY, dx: e.clientX - r.left, dy: e.clientY - r.top, r, comecou: false, lugar: `${it.x},${it.y},${it.w},${it.h}` };
    grade.setPointerCapture(e.pointerId);
    e.preventDefault();
  });
  const aoMover = (e) => {
    const g = gesto; if (!g) return;
    g.px = e.clientX; g.py = e.clientY;
    if (!g.comecou) {
      if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < 5) return;
      g.comecou = true; document.body.classList.add('wd-mexendo');
      if (g.tipo === 'mover') {
        g.sombra = Object.assign(document.createElement('div'), { className: 'wd-sombra' }); grade.append(g.sombra); posicionar(g.sombra, g.it);
        Object.assign(g.no.style, { width: g.r.width + 'px', height: g.r.height + 'px', left: g.r.left + 'px', top: g.r.top + 'px' }); g.no.classList.add('arrastando'); corrigir(g);
      } else { // a janela segue o ponteiro em pixels; a sombra mostra onde ela vai assentar na grade
        g.sombra = Object.assign(document.createElement('div'), { className: 'wd-sombra' }); grade.append(g.sombra); posicionar(g.sombra, g.it);
        Object.assign(g.no.style, { width: g.r.width + 'px', height: g.r.height + 'px', left: g.r.left + 'px', top: g.r.top + 'px' }); g.no.classList.add('arrastando', 'redimensionando'); corrigir(g);
        g.medida = Object.assign(document.createElement('span'), { className: 'wd-medida' }); g.no.append(g.medida);
      }
      document.body.dataset.lado = g.lado;
      if (g.tipo === 'mover') rolo = requestAnimationFrame(rolagem);
    }
    const { r, c, cw } = medida(), lista = g.vs || arranjo.itens, min = widget(g.id).min;
    if (g.tipo === 'mover') {
      const left = e.clientX - g.dx, top = e.clientY - g.dy;
      // o widget fica sob o ponteiro mesmo quando a página rola no meio do arrasto: mede onde ele caiu e compensa
      g.cx ||= 0; g.cy ||= 0;
      g.no.style.transform = `translate(${left - g.r.left + g.cx}px, ${top - g.r.top + g.cy}px)`;
      const onde = g.no.getBoundingClientRect(), ex = left - onde.left, ey = top - onde.top;
      if (Math.abs(ex) > 0.5 || Math.abs(ey) > 0.5) { g.cx += ex; g.cy += ey; g.no.style.transform = `translate(${left - g.r.left + g.cx}px, ${top - g.r.top + g.cy}px)`; }
      const x = Math.max(0, Math.min(c - g.it.w, Math.round((left - r.left) / (cw + VAO)))), y = Math.max(0, Math.round((top - r.top) / (LINHA + VAO)));
      // quanto do menor dos dois está coberto (0 a 1), com o arrastado onde o ponteiro o leva
      const coberto = (o) => {
        const ql = r.left + o.x * (cw + VAO), qt = r.top + o.y * (LINHA + VAO), qw = o.w * (cw + VAO) - VAO, qh = o.h * (LINHA + VAO) - VAO;
        const ow = Math.min(left + g.r.width, ql + qw) - Math.max(left, ql), oh = Math.min(top + g.r.height, qt + qh) - Math.max(top, qt);
        return ow <= 0 || oh <= 0 ? 0 : (ow * oh) / Math.min(g.r.width * g.r.height, qw * qh);
      };
      // quem acabou de trocar com o arrastado só troca de novo depois que o arrastado sair de cima dele (senão fica indo e voltando)
      if (g.trocou && coberto(g.trocou) < 0.7) g.trocou = null;
      if (x !== g.it.x || y !== g.it.y) {
        // lugar livre: vai. Lugar ocupado: só toma o lugar do outro quando o que você arrasta cobre 70% dele
        // (ou 70% de si mesmo, se for o menor dos dois).
        const batem = lista.filter((o) => o !== g.it && colide({ x, y, w: g.it.w, h: g.it.h }, o));
        let troca = null, maior = 0;
        for (const o of batem) { if (o === g.trocou) continue; const f = coberto(o); if (f >= 0.7 && f > maior) { maior = f; troca = o; } }
        if (!batem.length || troca) {
          const ax = g.it.x, ay = g.it.y;
          if (troca) {
            const igual = troca.w === g.it.w, ty = troca.y;
            // na horizontal: mais estreito que o outro fica onde o ponteiro está, dentro dele; senão, encaixa na coluna dele
            g.it.x = g.it.w <= troca.w ? Math.max(troca.x, Math.min(troca.x + troca.w - g.it.w, x)) : Math.max(0, Math.min(c - g.it.w, igual ? troca.x : x));
            if (igual) troca.x = ax; // mesma largura: troca de coluna também; larguras diferentes: o outro fica na coluna dele
            // para baixo: fica logo abaixo do outro (que sobe para o buraco, se couber lá); assenta já, para a sombra mostrar onde vai ficar
            if (ty > ay) { g.it.y = ty + troca.h; arrumar(lista, null, c, g.it); }
            else { g.it.y = ty; troca.y = ay; } // para cima ou para o lado: toma o lugar, e o outro fica logo abaixo (ou onde este estava)
            g.trocou = troca;                   // nos dois casos, os vizinhos de linha do arrastado não saem do lugar
          } else { g.it.x = x; g.it.y = y; }
          comAnimacao(() => { arrumar(lista, g.it, c, troca); if (g.vs) for (const v of g.vs) { const n = vivos.get(v.id)?.no; if (n && v !== g.it) posicionar(n, v); } else aplicar({ corpos: false }); posicionar(g.sombra, g.it); });
        }
      }
    } else {
      const mw = c === COLS ? min[0] : Math.ceil(min[0] / 2), passoX = cw + VAO, passoY = LINHA + VAO, dx = e.clientX - g.x0, dy = e.clientY - g.y0;
      const minW = mw * passoX - VAO, minH = min[1] * passoY - VAO;
      let L = g.r.left, R = g.r.right, B = g.r.bottom;
      if (g.lado.includes('e')) R = Math.min(r.right, Math.max(L + minW, R + dx));
      if (g.lado.includes('w')) L = Math.max(r.left, Math.min(R - minW, L + dx));
      if (g.lado.includes('s')) B = Math.max(g.r.top + minH, Math.min(g.r.top + 12 * passoY - VAO, B + dy));
      Object.assign(g.no.style, { left: L - g.ox + 'px', width: R - L + 'px', height: B - g.r.top + 'px' });
      let { x, w, h } = g.it;
      if (g.lado.includes('e')) w = Math.max(mw, Math.min(c - x, Math.round((R - r.left + VAO) / passoX) - x));
      if (g.lado.includes('w')) { x = Math.max(0, Math.min(g.fim - mw, Math.round((L - r.left) / passoX))); w = g.fim - x; }
      if (g.lado.includes('s')) h = Math.max(min[1], Math.min(12, Math.round((B - g.r.top + VAO) / passoY)));
      g.medida.textContent = `${c === COLS ? w : w * 2} × ${h}`;
      if (x !== g.it.x || w !== g.it.w || h !== g.it.h) { Object.assign(g.it, { x, w, h });
        comAnimacao(() => { arrumar(lista, g.it, c); if (g.vs) { for (const v of g.vs) { const n = vivos.get(v.id)?.no; if (n && v !== g.it) posicionar(n, v); } } else aplicar({ corpos: false }); posicionar(g.sombra, g.it); });
        desenharCorpo(g.id); }
    }
  };
  grade.addEventListener('pointermove', aoMover);
  // perto do topo ou do fim da janela, a página rola sozinha enquanto você arrasta (mais rápido quanto mais perto da borda)
  let rolo = 0;
  function rolagem() {
    const g = gesto; if (!g || !g.comecou || g.tipo !== 'mover') { rolo = 0; return; }
    const M = 110, teto = document.getElementById('topo')?.getBoundingClientRect().bottom || 0, H = innerHeight;
    const v = g.py > H - M ? Math.min(1, (g.py - (H - M)) / M) : g.py < teto + M ? -Math.min(1, (teto + M - g.py) / M) : 0;
    if (v) { const y0 = scrollY; scrollBy({ top: Math.sign(v) * (4 + Math.abs(v) * 20), behavior: 'instant' }); if (scrollY !== y0) aoMover({ clientX: g.px, clientY: g.py }); }
    rolo = requestAnimationFrame(rolagem);
  }
  const soltar = () => {
    const g = gesto; if (!g) return; gesto = null; cancelAnimationFrame(rolo); rolo = 0;
    document.body.classList.remove('wd-mexendo'); delete document.body.dataset.lado;
    if (!g.comecou) return;
    g.sombra?.remove(); g.medida?.remove(); g.no.classList.remove('arrastando', 'redimensionando'); Object.assign(g.no.style, { transform: '', width: '', height: '', left: '', top: '' });
    if (g.vs) gravarVista(g.vs); else arrumar(arranjo.itens);
    const ref = refDe(g.id); if (ref?.novo) delete ref.novo;
    comAnimacao(() => aplicar());
    salvar();
    if (g.lugar !== `${g.it.x},${g.it.y},${g.it.w},${g.it.h}`) document.dispatchEvent(new CustomEvent('lifeos:feito', { detail: 'widget' }));
  };
  grade.addEventListener('pointerup', soltar);
  grade.addEventListener('pointercancel', soltar);
  // pelo teclado: setas movem, Shift + setas mudam o tamanho (com o foco na alça do widget)
  grade.addEventListener('keydown', (e) => {
    const al = e.target.closest('.wd-alca'); if (!al || !/^Arrow/.test(e.key) || modo() !== COLS) return;
    e.preventDefault();
    const id = al.closest('.wd').dataset.w, it = refDe(id), min = widget(id).min, d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (e.shiftKey) { it.w = Math.max(min[0], Math.min(COLS - it.x, it.w + d[0])); it.h = Math.max(min[1], Math.min(12, it.h + d[1])); }
    else if (d[1] > 0) { // descer: passa para baixo do vizinho de baixo
      const abaixo = arranjo.itens.filter((o) => o !== it && o.x < it.x + it.w && it.x < o.x + o.w && o.y >= it.y + it.h).sort((a, b) => a.y - b.y)[0]; if (abaixo) it.y = abaixo.y + abaixo.h;
    } else { it.x = Math.max(0, Math.min(COLS - it.w, it.x + d[0])); it.y = Math.max(0, it.y + d[1]); }
    comAnimacao(() => { arrumar(arranjo.itens, it); arrumar(arranjo.itens); aplicar(); });
    salvar(); vivos.get(id)?.no.querySelector('.wd-alca').focus();
  });

  // ---------------------------------------------------------------- menu do widget e a janela "Widgets"
  function menuWidget(botao, id) {
    const it = refDe(id), w = widget(id), cel = modo() === 1;
    const m = app.menu(botao, `<h4>${esc(w.nome)}</h4>
      ${cel ? `<button data-pos="-1">${svg('arrowup')}Subir</button><button data-pos="1">${svg('chevdown')}Descer</button><hr>` : ''}
      <a href="#/${w.rota}">${svg('external')}Abrir ${esc(w.curto || w.nome)}</a><button data-tira="1">${svg('x')}Tirar do Início</button>`);
    m?.addEventListener('click', (ev) => {
      const b = ev.target.closest('button'); if (!b || b.disabled) return;
      if (b.dataset.pos) { const ord = [...arranjo.itens].sort((a, c) => a.y - c.y || a.x - c.x), k = ord.indexOf(it), o = ord[k + +b.dataset.pos];
        if (o) { [it.x, it.y, o.x, o.y] = [o.x, o.y, it.x, it.y]; arrumar(arranjo.itens); comAnimacao(() => aplicar()); salvar(); } } // troca de lugar com o vizinho, sem achatar o arranjo do computador
      else if (b.dataset.tira) { if (id === 'passos') { const s = lerPassos(); s.fechado = 1; try { localStorage.setItem('lifeos-passos', JSON.stringify(s)); } catch { /* ok */ } }
        tirar(id); comAnimacao(() => aplicar()); app.toast(`${esc(w.curto || w.nome)} saiu do Início. Para trazer de volta, use <b>Widgets</b>.`); }
      document.querySelector('.menu')?.remove();
    });
  }
  function janelaWidgets() {
    const grupos = [['lifeos', 'Do LifeOS', 'vêm com o LifeOS e entram no Início sozinhos'], ['app', 'Seus apps', 'todo app que você cria ganha um'], ['artefato', 'Artefatos', 'um artefato vivo também pode ficar aqui']];
    const j = app.janela(`<div class="janela-cab">${svg('dash')}Widgets do Início<button class="btn-ic nu direita" data-fechar title="Fechar">${svg('x')}</button></div>
      <div class="janela-corpo wd-cat" id="wd-cat"></div>
      <div class="janela-pe"><button class="btn" id="wd-rest">${svg('refresh')}Restaurar o arranjo original</button><button class="btn pri" data-fechar>Pronto</button></div>`, { classe: 'wd-janela' });
    const des = () => { const cat = catalogo(), tem = new Set(arranjo.itens.map((x) => x.id));
      j.el.querySelector('#wd-cat').innerHTML = `<p class="p suave">No Início, arraste um widget pelo topo para mudar de lugar e puxe as bordas dele para mudar o tamanho, como numa janela.</p>` + grupos.map(([g, n, d]) => `<section><h4>${n}<small class="suave">${d}</small></h4>
        ${cat.filter((w) => w.de === g).map((w) => `<label class="wd-cat-i"><input type="checkbox" data-wid="${esc(w.id)}" ${tem.has(w.id) ? 'checked' : ''}>${svg(w.ic)}<span>${esc(w.nome)}</span><small>${w.tam[0]} × ${w.tam[1]}</small></label>`).join('')}</section>`).join(''); };
    des();
    j.el.addEventListener('change', (e) => { const c = e.target.closest('[data-wid]'); if (!c) return; const id = c.dataset.wid;
      if (c.checked) { if (id === 'passos') { const s = lerPassos(); delete s.fechado; try { localStorage.setItem('lifeos-passos', JSON.stringify(s)); } catch { /* ok */ } } por(id); } else tirar(id);
      comAnimacao(() => aplicar()); });
    j.el.querySelector('#wd-rest').addEventListener('click', () => { restaurar(); for (const [, v] of vivos) { v.parar?.(); v.no.remove(); } vivos.clear(); aplicar(); des(); app.toast('O Início voltou ao arranjo original.'); });
  }

  // ---------------------------------------------------------------- estado de agora (o herói) e o que muda sozinho
  const status = () => {
    const lente = dominio(loja.lente), naL = (r) => loja.naLente(loja.dominioDe(r)), rod = loja.rodando().length, ag = loja.aguardando().filter(naL), novas = loja.novas().filter(naL).length;
    if (I.LIGADA) el.querySelector('#ini-ola').textContent = I.saudacao();
    el.querySelector('#ini-status').innerHTML = `${I.LIGADA ? I.hojePorExtenso() : 'quinta, 26 de novembro'} · ${lente ? `vendo só ${pilulaDominio(lente.id, { lente: true })} · ` : ''}${novas ? `<a href="#/entregas"><b>${novas}</b> ${novas === 1 ? 'entrega nova' : 'entregas novas'}</a>` : 'nenhuma entrega nova'}${ag.length ? ` e <a href="#/aprovacoes"><b>${ag.length}</b> ${ag.length === 1 ? 'coisa espera' : 'coisas esperam'} o seu ok</a>` : ''}${rod ? ` · o Claude está preparando mais ${rod}` : ''}.`;
  };
  const atualizarTudo = () => {
    status();
    // o arranjo mudou em outro navegador (as preferências chegaram pelo SSE): vale aqui também, se você não está no meio de um gesto
    if (!gesto && sincronizarArranjo()) { for (const [, v] of vivos) { v.parar?.(); v.no.remove(); } vivos.clear(); aplicar(); }
    if (completar()) comAnimacao(() => aplicar());
    for (const [id, v] of vivos) { const w = widget(id); if (w?.atualizar && v.ctx) w.atualizar(v.no.querySelector('.wd-corpo'), v.ctx); contar(id); }
  };
  aplicar(); status();

  el.addEventListener('click', (e) => {
    const p = e.target.closest('[data-pedir]');
    if (p) { if (p.dataset.pedir) { const r = loja.criar(p.dataset.pedir, { modelo: 'Opus', origem: 'voce', tela: 'Início' }); app.toast('O Claude começou. Aviso quando o resultado estiver pronto.'); app.ir('entregas/' + r.id); } else app.abrirPaleta(); return; }
    if (e.target.closest('#ini-widgets')) { janelaWidgets(); return; }
    const mn = e.target.closest('.wd-menu'); if (mn) { menuWidget(mn, mn.closest('.wd').dataset.w); return; }
    const f = e.target.closest('[data-fazer]');
    if (f) {
      const k = f.dataset.fazer;
      if (k === 'pedir') app.abrirPaleta();
      else if (k === 'pipeline') { const r = loja.rodando()[0] || loja.execucoes[0]; app.ir(r ? 'atividade/' + r.id : 'atividade'); }
      else if (k === 'aprovar') app.ir(loja.aguardando()[0] ? 'aprovacoes/' + loja.aguardando()[0].id : 'aprovacoes');
      else if (k === 'tema') document.querySelector('#btn-tema').click();
      else if (k === 'tour') document.dispatchEvent(new CustomEvent('lifeos:ajuda'));
    }
  });
  el.addEventListener('change', (e) => { const c = e.target.closest('[data-t]'); if (c) setTimeout(() => (I.LIGADA ? I.concluirTarefa(c.dataset.t) : loja.marcarTarefa(+c.dataset.t)), 250); });
  let colunas = modo();
  const ro = new ResizeObserver(() => { const m = modo(); if (m !== colunas) { colunas = m; aplicar(); } });
  ro.observe(grade);
  const passos = () => { const v = vivos.get('passos'); if (v?.ctx) widget('passos').atualizar(v.no.querySelector('.wd-corpo'), v.ctx); };
  document.addEventListener('lifeos:passos', passos);
  const parar = [loja.em('muda', atualizarTudo), loja.em('lente', atualizarTudo)];
  return () => { ro.disconnect(); parar.forEach((f) => f()); document.removeEventListener('lifeos:passos', passos); for (const [, v] of vivos) v.parar?.(); };
}

export const paginas = [{
  rota: '', area: '', titulo: null, render, classe: 'tela-cheia',
  tour: {
    nome: 'Início',
    resumo: 'A sua tela de widgets. Cada parte do LifeOS e cada app seu tem um widget com o que importa agora. Arraste pelo topo para mudar de lugar, puxe as bordas para mudar o tamanho e escolha em Widgets quais ficam. O arranjo é seu e fica guardado neste navegador.',
    regioes: [
      { sel: '[data-tour="inicio.status"]', titulo: 'A saudação e o estado de agora', tipo: ['A'], voce: 'Lê, numa frase, a data, quantas entregas novas há, quantas coisas esperam o seu ok e quantos pedidos o Claude ainda está preparando. Os números de entregas e de aprovações são links: um clique abre Entregas ou Aprovações.', claude: 'Nada aqui: a frase só conta o que ele já deixou pronto, o que parou para o seu ok e o que ainda está rodando.', como: 'a data e a saudação são as do relógio da ponte; os números vêm das execuções (`GET /api/estado` e o SSE `/api/eventos`), e a frase se refaz sozinha sempre que uma execução muda de estado' },
      { sel: '[data-tour="inicio.personalizar"]', titulo: 'Widgets: o que fica no Início', tipo: ['A'], voce: 'Abre a janela "Widgets do Início". Em três grupos (Do LifeOS, Seus apps, Artefatos), marque a caixa de um widget para pôr no Início e desmarque para tirar: vale na hora. Ao lado de cada nome está o tamanho padrão dele, em colunas × linhas. "Restaurar o arranjo original" desfaz tudo o que você mexeu; "Pronto", o × ou um clique fora fecham a janela.', claude: 'Nada na janela. Quando ele cria um app novo para você, o widget do app entra sozinho no topo do Início, marcado como "novo".', como: 'um widget posto de volta entra no topo, no tamanho padrão; o que você tirou fica anotado e não volta sozinho', experimente: 'Abra Widgets e marque um artefato: ele aparece no topo da grade.' },
      { sel: '[data-tour="inicio.planejar"]', titulo: 'Planejar a semana', tipo: ['B'], voce: 'Um clique pede a skill `/planejar-semana`, sem digitar nada, e leva você à entrega desse pedido para acompanhar. No celular este botão não aparece: peça pelo chat.', claude: 'Lê a agenda, as tarefas abertas e os hábitos, monta o plano e publica o resultado em Entregas.', como: 'uma execução `/planejar-semana` (`POST /api/execucoes`, origem você, modelo Opus); por ser pedido seu, não passa por Aprovações' },
      { sel: '[data-tour="inicio.pedir"]', titulo: 'Pedir ao Claude', tipo: ['B'], voce: 'Um clique põe o cursor no chat flutuante (e o reabre, se estiver minimizado). É o mesmo que apertar `/` ou `Ctrl` + `K`. Escreva o pedido e dê Enter.', claude: 'Só trabalha depois que você envia o pedido no chat; o resultado chega em Entregas.' },
      { sel: '[data-tour="inicio.grade"]', titulo: 'A grade de widgets', tipo: ['A'], voce: 'Cada parte do LifeOS e cada app seu tem um widget. A grade tem 12 colunas e linhas de altura fixa; os widgets sobem sozinhos para não deixar buraco. Em tela de tablet a grade vira 6 colunas; no celular, uma coluna só, na ordem do arranjo (lá não se arrasta: use Subir e Descer no ⋯ de cada widget).', claude: 'Nada no arranjo: ele é seu. Os widgets mostram o que o Claude deixou pronto em cada parte e se atualizam sozinhos quando algo muda.', como: 'o arranjo (lugar e tamanho de cada widget, e quais você tirou) fica neste navegador (`localStorage`, chave `lifeos-inicio-v2`) e, com a ponte, também em `.lifeos/preferencias.json` no cofre (`PUT /api/preferencias`, a mesma chave): outro navegador abre o Início igual. Vale o arranjo mais novo' },
      { sel: '[data-tour="inicio.mover"]', titulo: 'O topo do widget: arrastar para mudar de lugar', tipo: ['A'], voce: 'Segure o topo de um widget e arraste; o retângulo tracejado mostra onde ele vai assentar. Lugar livre: ele vai. Lugar ocupado: ele só toma o lugar do outro quando cobre 70% dele (ou 70% de si mesmo, se for o menor dos dois); antes disso, ninguém sai do lugar. Perto do alto ou do fim da janela, a página rola sozinha. Pelo teclado: `Tab` até a alça (a grade de pontos que aparece à esquerda do nome) e as setas movem o widget.', claude: 'Nada: é só o front.', como: 'ao soltar, o arranjo é guardado neste navegador e nas preferências do cofre', experimente: 'Arraste "E-mail" para cima de "Esperando o seu ok": os dois só trocam de lugar quando um cobre 70% do outro.' },
      { sel: '[data-tour="inicio.nome"]', titulo: 'O nome, as marcas e a contagem', tipo: ['A'], voce: 'O nome é um link: um clique abre a área do widget (Entregas, Agenda, o app…). Ao lado dele podem aparecer as marcas "app" (um app seu), "artefato" (um artefato vivo) e "novo" (um app que acabou de chegar). À direita do topo, o número é a contagem do widget: entregas não lidas, aprovações pendentes, tarefas abertas ou e-mails que precisam de você.', claude: 'Nada: é só o front.' },
      { sel: '[data-tour="inicio.tamanho"]', titulo: 'As bordas: mudar o tamanho', tipo: ['A'], voce: 'Puxe uma borda, como numa janela: a da direita ou a da esquerda muda a largura, a de baixo muda a altura e os dois cantos de baixo mudam as duas. Uma etiqueta mostra o tamanho em colunas × linhas enquanto você puxa. Cada widget tem um mínimo (3 × 2 na maioria; 4 × 3 em Memória, Primeiros passos e artefatos) e vai até 12 linhas de altura. O widget mostra mais quando cresce. Pelo teclado: com o foco na alça, `Shift` + setas muda o tamanho.', claude: 'Nada: é só o front.', como: 'pequeno: até 2 linhas ou 2 colunas · grande: 6 colunas e 4 linhas ou mais · médio: o resto', experimente: 'Puxe a borda de baixo de "E-mail": com 3 linhas ele passa a listar os e-mails que precisam de você.' },
      { sel: '[data-tour="inicio.menu"]', titulo: 'O menu ⋯ do widget', tipo: ['A'], voce: 'Abre um menu com duas ações: "Abrir" leva à área do widget e "Tirar do Início" remove o widget da grade (para trazer de volta, use Widgets). No celular o menu ganha também "Subir" e "Descer", que trocam a ordem dos widgets.', claude: 'Nada: é só o front.' },
      { sel: '[data-tour="inicio.atividade"]', titulo: 'O que o Claude deixou pronto', tipo: ['B', 'C'], voce: 'Lê as últimas entregas: o plano, o resumo, o achado. As novas têm um ponto laranja, e o número no topo conta as que você ainda não leu. Clique num título para abrir a entrega. Mais alto, o widget lista mais entregas; pequeno, mostra só os títulos, sem o resumo.', claude: 'Escreve cada resultado no LifeOS: alguns você pediu, outros ele fez sozinho numa rotina.', como: 'o LifeOS é a fonte da verdade: todo resultado chega em Entregas' },
      { sel: '[data-tour="inicio.hoje"]', titulo: 'Hoje na Agenda', tipo: ['A'], voce: 'Vê os próximos compromissos de hoje (o que já começou vem marcado "agora") e as tarefas abertas. Clique num compromisso para abrir o item na Agenda; marque a caixa de uma tarefa para concluí-la aqui mesmo. A etiqueta ao lado de uma tarefa é a skill ligada a ela. Pequeno, o widget mostra só o próximo compromisso e quantas tarefas estão abertas.', claude: 'Nada aqui: ele planeja a semana na Agenda, quando você pede.' },
      { sel: '[data-tour="inicio.aprovacoes"]', titulo: 'Esperando o seu ok', tipo: ['C'], voce: 'Vê o que parou para a sua revisão: em negrito a ação que falta aprovar, embaixo a entrega a que ela pertence. Clique para revisar e decidir em Aprovações; "e mais N" abre a lista inteira. Mais alto, o widget mostra mais pendências. Sem nada pendente, ele diz "Nada espera você".', claude: 'Parou uma rotina antes de agir fora do LifeOS (enviar, pagar, agendar, publicar) e espera o seu ok.' },
      { sel: '[data-tour="inicio.email"]', titulo: 'E-mail', tipo: ['A', 'C'], voce: 'Vê quantos e-mails precisam de você. Com 3 linhas de altura ou mais, o widget lista esses e-mails (remetente, assunto e hora): um clique abre o e-mail.', claude: 'A rotina de triagem classifica a caixa e separa o que pede uma resposta ou decisão sua.' },
      { sel: '[data-tour="inicio.memoria"]', titulo: 'Memória: a galáxia', tipo: ['A', 'B'], voce: 'Vê tudo que o Claude lê e pode mudar, como uma galáxia. O ponto que brilha no centro é o Claude. Em volta, por órbita e por cor: as skills (azul), as rotinas (amarelo), os apps (verde, com as notas de cada app girando em volta como luas), os artefatos (rosa) e, no disco de fora, as suas notas (branco), em braços, um por pasta.', claude: 'Lê tudo que orbita aqui antes de trabalhar e escreve na memória o que aprende.', como: 'cada ponto é uma coisa de verdade do cofre, lida do índice (`GET /api/galaxia`): uma skill de `.claude/skills/`, uma rotina de `.lifeos/rotinas/`, um app, um artefato de `artefatos/` ou uma nota' },
      { sel: '[data-tour="inicio.gx-cena"]', titulo: 'Girar, aproximar e abrir', tipo: ['A'], voce: 'Arraste para girar e inclinar; com o botão direito (ou `Shift` + arrastar) você desloca o plano. A roda do mouse só dá zoom depois de um clique dentro do widget: antes disso ela rola a página, e clicar fora devolve a roda à página. Passe o cursor num ponto para ver o nome, o tipo e um resumo; clique para abrir. Os nomes aparecem conforme você se aproxima: Claude e apps sempre, depois skills e rotinas, artefatos e, bem de perto, as notas.', claude: 'Nada: é só o front.', experimente: 'Clique dentro da galáxia, role para aproximar de um app e passe o cursor nas luas dele.' },
      { sel: '[data-tour="inicio.gx-legenda"]', titulo: 'A legenda liga e desliga tipos', tipo: ['A'], voce: 'Cada linha mostra a cor, o tipo e quantos pontos há. Clique para esconder ou mostrar um tipo: Skills, Rotinas, Apps, Notas dos apps, Artefatos e Notas. O que você esconde continua escondido na próxima visita.', claude: 'Nada: é só o front.', como: 'a escolha fica neste navegador, na chave `lifeos-galaxia-ocultos`' },
      { sel: '[data-tour="inicio.gx-zoom"]', titulo: 'Aproximar, afastar e recentrar', tipo: ['A'], voce: 'O `+` aproxima, o `−` afasta e o alvo devolve a galáxia ao ângulo, ao zoom e ao centro do começo. Funcionam sem precisar clicar antes na galáxia.', claude: 'Nada: é só o front.' },
      { sel: '[data-tour="inicio.gx-chips"]', titulo: 'Caixa de entrada e Triagem', tipo: ['A', 'B'], voce: 'Dois atalhos com contagem: "Caixa de entrada" abre as capturas que ainda esperam destino e "Triagem" abre as propostas do Claude para as suas notas.', claude: 'Sugere o destino de cada captura e, na triagem, propõe ligações, notas novas e junções de duplicatas. Nada muda sem você aceitar.' },
      { sel: '[data-tour="inicio.passos"]', titulo: 'Primeiros passos', tipo: ['A'], voce: 'Segue a lista de cinco passos para conhecer o LifeOS fazendo: pedir algo ao Claude, ver como um resultado foi feito, aprovar algo, trocar o tema e fazer um tour. O botão "Fazer" leva direto ao lugar de cada um. Cada item se marca sozinho quando você conclui, e os que faltam ficam em cima. Pelo ⋯ dá para tirar do Início (e ele não volta sozinho).', claude: 'Nada: é o seu roteiro de chegada.', como: 'o progresso fica neste navegador, na chave `lifeos-passos`' },
      { sel: '[data-w="app:financas"]', titulo: 'O widget de um app: Finanças', tipo: ['A', 'C'], voce: 'Vê o gasto do mês contra o orçamento, a barra do quanto já foi e as categorias mais perto do teto (duas no tamanho médio, quatro no grande, nenhuma no pequeno). Quando uma conta espera o seu ok, o aviso no pé leva a Aprovações. O nome no topo abre o app.', claude: 'As skills do app categorizam os gastos e mantêm esses números em dia.' },
      { sel: '[data-w="app:treino"]', titulo: 'O widget de um app: Treino', tipo: ['A', 'C'], voce: 'Vê o treino de hoje, quantos exercícios já fez, a semana em sete barras (feito, hoje, descanso) e quantas sessões já foram. No tamanho médio ou grande aparece também a nota do Claude sobre o treino. O nome no topo abre o app.', claude: 'A skill do app ajusta o plano da semana e deixa a nota.' },
      { sel: '[data-tour="inicio.app"]:not([data-w="app:financas"]):not([data-w="app:treino"])', titulo: 'O widget de um app novo', tipo: ['A', 'B'], voce: 'Todo app que você cria ganha um widget: quantas notas há na pasta do app, a descrição e as skills dele. Ele entra sozinho no topo do Início, com a marca "novo", que some quando você o arrasta ou muda o tamanho dele.', claude: 'Cria a pasta, a tela e a skill do app quando você pede um app novo; o widget vem junto.' },
      { sel: '[data-tour="inicio.habitos"]', titulo: 'Hábitos', tipo: ['A'], voce: 'Vê os hábitos das últimas semanas: cada quadradinho é um dia (as colunas são semanas, de segunda a domingo) e, quanto mais forte a cor, mais hábitos feitos no dia. Passe o cursor num dia para ver quantos. Mais largo, o widget mostra mais semanas (até 52); pequeno, mostra 8. O nome no topo abre os Hábitos na Agenda.', claude: 'Nada: marcar hábito é só gravar num arquivo. Ele lê esse histórico quando planeja a sua semana.', como: 'os hábitos de `habitos/` e os check-ins deles, somados pela ponte em 52 semanas (`GET /api/habitos/grade`); a sequência conta os dias seguidos com algum hábito feito' },
      { sel: '[data-tour="inicio.habitos-modo"]', titulo: 'Gráfico ou Skyline 3D', tipo: ['A'], voce: 'Troca entre o gráfico plano e o Skyline 3D: o ano inteiro em barras, uma por dia, mais alta quanto mais hábitos. Arraste para girar e passe o cursor numa barra para ver o dia. O seletor só aparece com o widget largo (6 colunas ou mais).', claude: 'Nada: é só o front.', experimente: 'Clique em "Skyline 3D" e arraste a cena para os lados.' },
      { sel: '[data-tour="inicio.diario"]', titulo: 'Diário de hoje', tipo: ['A'], voce: 'Vê a pergunta do dia, um trecho do que você já escreveu hoje e as cinco carinhas de humor (a marcada é a de hoje). As carinhas e o botão "Escrever" (ou "Continuar", se já houver texto) abrem o Diário: é lá que você escreve e marca o humor. Pequeno, o widget esconde a pergunta.', claude: 'Nada aqui. À noite, a rotina do diário lê o que você escreveu e procura padrões.' },
      { sel: '[data-tour="inicio.rotinas"]', titulo: 'Próximas rotinas', tipo: ['C'], voce: 'Lê as rotinas e quando cada uma roda de novo. Mais alto, o widget lista mais rotinas. As linhas não são clicáveis: o nome no topo (ou "Abrir" no ⋯) leva a Rotinas.', claude: 'Roda cada rotina sozinho, no horário dela.', como: 'o agendador da ponte lê `.lifeos/rotinas/*.yaml` e roda cada rotina ligada no horário; a lista vem em ordem da próxima a rodar' },
      { sel: '[data-tour="inicio.uso"]', titulo: 'Uso do plano', tipo: ['A'], voce: 'Vê quanto do plano do Claude já foi usado: a sessão atual (com o tempo até reiniciar), a semana com todos os modelos e, do tamanho médio para cima, as semanas por modelo e o que mais usou nesta semana (≈ % da semana). A barra fica amarela a partir de 60% e vermelha a partir de 85%. O nome no topo abre Insights.', claude: 'Nada aqui: são só os medidores do que ele consumiu.', como: 'do seu plano do Claude, o mesmo que o /usage: a ponte lê no Claude Code sem chamar o modelo (ao subir, a cada 5 min enquanto ele trabalha e antes e depois de cada execução); sem leitura, o campo diz por quê. "O que mais usou" soma a diferença antes/depois de cada execução: aproximado, porque outras sessões do Claude no mesmo período contam junto' },
      { sel: '[data-tour="inicio.artefato"]', titulo: 'Um artefato no Início', tipo: ['A', 'B'], voce: 'Usa o artefato aqui mesmo, dentro do widget (uma calculadora, um gráfico, uma página). O nome no topo abre a nota do artefato na Memória. Qualquer artefato pode virar widget: marque-o em Widgets.', claude: 'Fez o artefato a partir das suas notas, quando você pediu. Um artefato vivo lê as notas de novo toda vez que aparece.' },
    ],
  },
}];
