// LifeOS v2 — o grafo 3D da Memória: cada nota é um nó, agrupado por pasta; os elos são as ligações entre notas.
// Mesmo molde do tres.js: um canvas que preenche `el`, tema lido das variáveis CSS (e relido quando <html data-tema> muda),
// ResizeObserver, pausa fora da tela, `sem-3d` se o WebGL falhar, respeita prefers-reduced-motion.
//
//   grafo(el, { nos: [{ id, nome, grupo, peso }], elos: [[a, b]], aoClicar(no), aoPassar(no | null), aoCores({ grupo: '#hex' }) })
//     → { destruir(), focar(id | null) }
//   coresFixas ({ grupo: 'sucesso' | 'link' | 'atencao' | … }: a cor do tema de cada grupo, em vez da ordem) ·
//   opções a mais: centro (id: grafo LOCAL, a nota no meio e as vizinhas em volta, com o nome de cada uma), grupos (ordem fixa das
//   pastas, para a cor de cada uma ser a mesma em qualquer recorte) e tamanho (multiplica o raio dos nós).
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

const PADRAO = {
  escuro: { bg: '#0d1117', borda: '#3d444d', fg: '#f0f6fc', 'fg-suave': '#9198a1', 'fg-fraco': '#6e7681', marca: '#ff6a2b', link: '#4493f8', sucesso: '#3fb950', atencao: '#d29922', perigo: '#f85149', feito: '#ab7df8' },
  claro: { bg: '#ffffff', borda: '#d1d9e0', fg: '#1f2328', 'fg-suave': '#59636e', 'fg-fraco': '#818b98', marca: '#d4500f', link: '#0969da', sucesso: '#1a7f37', atencao: '#9a6700', perigo: '#d1242f', feito: '#8250df' },
};
function corCss(txt) {
  let m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/.exec(txt);
  if (m) return new THREE.Color().setRGB(+m[1] / 255, +m[2] / 255, +m[3] / 255, THREE.SRGBColorSpace);
  m = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(txt);
  if (m) return new THREE.Color().setRGB(+m[1], +m[2], +m[3], THREE.SRGBColorSpace);
  return null;
}
function lerTema(el) {
  const sonda = document.createElement('span');
  sonda.style.cssText = 'position:absolute;width:0;height:0;visibility:hidden;pointer-events:none';
  el.append(sonda);
  const claro = document.documentElement.dataset.tema === 'claro';
  const base = PADRAO[claro ? 'claro' : 'escuro'], t = { claro };
  for (const k of Object.keys(base)) {
    sonda.style.color = ''; sonda.style.color = `var(--${k}, ${base[k]})`;
    t[k.replace(/-(\w)/, (_, c) => c.toUpperCase())] = corCss(getComputedStyle(sonda).color) || new THREE.Color(base[k]);
  }
  sonda.remove();
  return t;
}
// mistura em sRGB (o que o olho espera)
const mixS = (a, b, t) => a.clone().convertLinearToSRGB().lerp(b.clone().convertLinearToSRGB(), t).convertSRGBToLinear();
const hex = (c) => '#' + c.getHexString();

function injetarEstilo() {
  if (document.getElementById('t3g-estilo')) return;
  const s = document.createElement('style');
  s.id = 't3g-estilo';
  s.textContent = `
    .t3g-canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: pan-y; outline: none; cursor: grab; }
    .t3g-canvas.arrasta { cursor: grabbing; } .t3g-canvas.sobre { cursor: pointer; }
    .t3g-rotulos { position: absolute; inset: 0; overflow: hidden; pointer-events: none; font: 600 12px/1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; }
    .t3g-rot { position: absolute; left: 0; top: 0; will-change: transform, opacity; white-space: nowrap; color: var(--fg-suave, #9198a1); text-shadow: 0 0 4px var(--bg, #0d1117), 0 0 8px var(--bg, #0d1117); }
    .t3g-no { font-weight: 500; font-size: 11px; max-width: 120px; overflow: hidden; text-overflow: ellipsis; } .t3g-no.centro { font-weight: 600; font-size: 12px; }
    .t3g-dica { position: absolute; left: 0; top: 0; padding: 4px 8px; border-radius: 6px; background: var(--fg, #f0f6fc); color: var(--bg, #0d1117); font-weight: 500; white-space: nowrap; box-shadow: 0 4px 12px rgba(0,0,0,.25); }
    .t3g-dica small { opacity: .7; font-weight: 400; margin-left: 6px; }
  `;
  document.head.append(s);
}
function fibonacci(n) {
  const out = [], g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = n === 1 ? 0 : 1 - (i / (n - 1)) * 2, r = Math.sqrt(Math.max(0, 1 - y * y)), t = g * i;
    out.push(new THREE.Vector3(Math.cos(t) * r, y, Math.sin(t) * r));
  }
  return out;
}
// pseudoaleatório estável a partir de um texto
function semente(txt) { let h = 2166136261; for (let i = 0; i < txt.length; i++) { h ^= txt.charCodeAt(i); h = Math.imul(h, 16777619); } return () => ((h = Math.imul(h ^ (h >>> 15), 2246822507) ^ Math.imul(h ^ (h >>> 13), 3266489909)) >>> 0) / 4294967296; }

const NULA = { destruir() {}, focar() {} };

export function grafo(el, { nos = [], elos = [], aoClicar, aoPassar, aoCores, centro = null, grupos: ordem = null, tamanho = 1, coresFixas = null } = {}) {
  injetarEstilo();
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
  const canvas = document.createElement('canvas');
  canvas.className = 't3g-canvas';
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true }); } catch { el.classList.add('sem-3d'); return NULA; }
  renderer.setClearColor(0x000000, 0);
  el.append(canvas);
  const rotulos = document.createElement('div');
  rotulos.className = 't3g-rotulos';
  el.append(rotulos);

  let tema = lerTema(el), destruido = false, visivel = true, w = 1, h = 1;
  // parado se o sistema pede menos movimento ou se Configurações → Aparência desligou (<html data-movimento="parado">)
  const lerReduz = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.movimento === 'parado';
  let reduz = lerReduz();
  const cena = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(46, 1, 0.1, 100);
  const mundo = new THREE.Group();
  cena.add(mundo);
  const luzA = new THREE.AmbientLight(0xffffff, 1.5), luzD = new THREE.DirectionalLight(0xffffff, 1.7);
  luzD.position.set(2, 4, 6);
  cena.add(luzA, luzD);

  // ---------------------------------------------------------------- posições: pastas numa esfera, notas em volta do CLAUDE.md da pasta
  const grupos = [...new Set(nos.map((n) => n.grupo))];
  const fora = grupos.filter((g) => g !== 'raiz');
  const foraCor = [...new Set([...(ordem || []), ...grupos])].filter((g) => g !== 'raiz'); // a ordem que decide a cor
  const local = !!centro && nos.some((n) => n.id === centro);
  const centros = {};
  // um esferoide achatado (mais largo que alto): aproveita o quadro largo e continua largo enquanto gira
  fibonacci(fora.length).forEach((v, i) => { centros[fora[i]] = v.multiply(new THREE.Vector3(4.1, 2.45, 4.1)); });
  centros.raiz = new THREE.Vector3(0, 0, 0);
  const porGrupo = {};
  nos.forEach((n) => (porGrupo[n.grupo] ||= []).push(n));
  const pos = {};
  if (local) {
    // grafo local: a nota no centro e as vizinhas numa casca achatada em volta
    const resto = nos.filter((n) => n.id !== centro), pts = fibonacci(Math.max(resto.length, 1));
    pos[centro] = new THREE.Vector3(0, 0, 0);
    // poucas vizinhas: um anel de frente para a câmera (com um pouco de profundidade); muitas: uma casca
    resto.forEach((n, i) => {
      const a0 = -Math.PI / 2 + (i / resto.length) * Math.PI * 2 + (resto.length === 2 ? Math.PI / 2 : 0.35);
      pos[n.id] = resto.length <= 10 ? new THREE.Vector3(Math.cos(a0) * 2.5, Math.sin(a0) * 1.4, (i % 2 ? 0.7 : -0.7)) : pts[i].clone().multiply(new THREE.Vector3(2.5, 1.5, 2.5));
    });
  } else for (const g of grupos) {
    const lista = porGrupo[g], cabeca = lista.find((n) => /CLAUDE\.md$/.test(n.id)) || lista[0];
    const resto = lista.filter((n) => n !== cabeca), pts = fibonacci(Math.max(resto.length, 1)), rnd = semente(g);
    pos[cabeca.id] = centros[g].clone();
    const raio = 0.55 + Math.sqrt(resto.length) * 0.2;
    // empurra o aglomerado para fora do centro, para a pasta "abrir" na direção de fora
    const eixo = centros[g].lengthSq() ? centros[g].clone().normalize() : new THREE.Vector3(0, 1, 0);
    resto.forEach((n, i) => {
      const p = pts[i].clone().multiplyScalar(raio * (0.8 + rnd() * 0.4)).add(eixo.clone().multiplyScalar(raio * 0.55));
      pos[n.id] = centros[g].clone().add(p);
    });
  }
  const viz = {};
  elos.forEach(([a, b]) => { (viz[a] ||= new Set()).add(b); (viz[b] ||= new Set()).add(a); });

  // ---------------------------------------------------------------- nós, elos, rótulos
  const geo = new THREE.SphereGeometry(1, 20, 14);
  const malhas = nos.filter((n) => pos[n.id]).map((n) => {
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.55, metalness: 0.05, transparent: true }));
    m.position.copy(pos[n.id]);
    m.userData = { no: n, r: (local ? (n.id === centro ? 0.2 : 0.12) : 0.075 + Math.min(0.11, Math.sqrt(n.peso || 1) * 0.03)) * tamanho, s: 1 };
    m.scale.setScalar(m.userData.r);
    mundo.add(m);
    return m;
  });
  const porId = Object.fromEntries(malhas.map((m) => [m.userData.no.id, m]));
  const elosOk = elos.filter(([a, b]) => pos[a] && pos[b]);
  const gElos = new THREE.BufferGeometry().setFromPoints(elosOk.flatMap(([a, b]) => [pos[a], pos[b]]));
  const mElos = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.5 });
  mundo.add(new THREE.LineSegments(gElos, mElos));
  const gDestaque = new THREE.BufferGeometry();
  const mDestaque = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.95 });
  const destaque = new THREE.LineSegments(gDestaque, mDestaque);
  mundo.add(destaque);

  const curto = (id) => id.split('/').pop().replace(/\.(md|csv)$/, '');
  // o rótulo de um nó: nome curto, sem a data na frente das entregas e sem passar de uma linha
  const rotuloDe = (id) => { let s = curto(id) === 'CLAUDE' ? id.replace(/\.md$/, '') : curto(id); if (id.startsWith('entregas/')) s = s.replace(/^\d{4}-\d{2}-\d{2} /, ''); return s.length > 26 ? s.slice(0, 25).trimEnd() + '…' : s; };
  const rot = local ? nos.filter((n) => pos[n.id]).map((n) => {
    // no grafo local cada nó leva o nome da nota, logo abaixo dele
    const d = document.createElement('span');
    d.className = 't3g-rot t3g-no' + (n.id === centro ? ' centro' : ''); d.textContent = rotuloDe(n.id);
    rotulos.append(d);
    return { d, p: pos[n.id], dy: n.id === centro ? 22 : 16, g: n.grupo, id: n.id };
  }) : fora.map((g) => {
    const d = document.createElement('span');
    d.className = 't3g-rot'; d.textContent = g + '/';
    rotulos.append(d);
    // o rótulo fica do lado de fora do aglomerado
    return { d, p: centros[g].clone().multiplyScalar(1.36), dy: 0, g };
  });
  const dica = document.createElement('div');
  dica.className = 't3g-dica'; dica.hidden = true;
  rotulos.append(dica);

  // ---------------------------------------------------------------- cores (do tema)
  let cores = {};
  function pintar() {
    const base = [tema.marca, tema.link, tema.sucesso, tema.feito, tema.atencao, tema.perigo];
    cores = { raiz: tema.fg };
    // as seis cores do tema; daí em diante, matizes que elas não usam (ciano, lima, rosa) com a mesma força do azul do tema,
    // e tons das duas primeiras
    const ref = {}; tema.link.getHSL(ref, THREE.SRGBColorSpace);
    const matiz = (h) => new THREE.Color().setHSL(h, ref.s * 0.8, ref.l, THREE.SRGBColorSpace);
    const extras = [mixS(tema.marca, tema.fg, 0.42), matiz(0.5), matiz(0.22), matiz(0.88), mixS(tema.link, tema.fg, 0.42)];
    foraCor.forEach((g, i) => { cores[g] = i < base.length ? base[i] : extras[(i - base.length) % extras.length]; });
    // cores fixas por grupo (ex.: o estágio da nota): { grupo: 'nome da cor do tema' }
    if (coresFixas) for (const [g, k] of Object.entries(coresFixas)) if (tema[k]) cores[g] = tema[k];
    malhas.forEach((m) => { m.material.color.copy(cores[m.userData.no.grupo]); m.material.emissive.copy(cores[m.userData.no.grupo]).multiplyScalar(tema.claro ? 0.08 : 0.22); });
    mElos.color.copy(tema.claro ? tema.fgFraco : tema.fgSuave);
    mElos.opacity = tema.claro ? 0.55 : 0.38;
    mDestaque.color.copy(tema.fg);
    luzA.intensity = tema.claro ? 2.3 : 1.5;
    rot.forEach((r) => { r.d.style.color = hex(mixS(cores[r.g] || tema.fg, tema.fg, local ? 0.6 : 0.35)); });
    aoCores?.(Object.fromEntries(Object.entries(cores).filter(([k]) => grupos.includes(k)).map(([k, c]) => [k, hex(c)])));
    aplicarFoco();
  }

  // ---------------------------------------------------------------- foco (nó sob o ponteiro ou fixado por focar())
  let sobre = null, fixo = null;
  function aplicarFoco() {
    const alvo = sobre || fixo, perto = alvo ? viz[alvo] || new Set() : null;
    malhas.forEach((m) => {
      const id = m.userData.no.id, on = !alvo || id === alvo || perto.has(id);
      m.material.opacity = on ? 1 : 0.16;
      m.userData.s = id === alvo ? 1.7 : alvo && perto.has(id) ? 1.2 : 1;
    });
    const seg = alvo ? elosOk.filter(([a, b]) => a === alvo || b === alvo).flatMap(([a, b]) => [pos[a], pos[b]]) : [];
    gDestaque.setFromPoints(seg);
    destaque.visible = seg.length > 0;
    mElos.opacity = (tema.claro ? 0.55 : 0.38) * (alvo ? 0.35 : 1);
    rot.forEach((r) => { r.fraco = !!alvo && (local ? r.id !== alvo && !(viz[alvo] || new Set()).has(r.id) : porId[alvo]?.userData.no.grupo !== r.g); });
  }

  // ---------------------------------------------------------------- câmera, giro, ponteiro
  let yaw = 0.5, pitch = 0.22, vy = 0, alvoYaw = null, alvoPitch = null, arrastando = false, moveu = 0, ult = null, parado = 0;
  function medir() {
    w = Math.max(1, el.clientWidth); h = Math.max(1, el.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    // afasta a câmera até caber: ~4,6 de meia altura e ~6,3 de meia largura (o esferoide + os aglomerados)
    const meio = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    cam.position.set(0, 0, Math.max((local ? 2.0 : 4.6) / meio, (local ? 3.2 : 6.3) / (meio * cam.aspect)) * 1.04);
    cam.updateProjectionMatrix();
  }
  const raio = new THREE.Raycaster();
  function achar(ev) {
    const r = canvas.getBoundingClientRect();
    raio.setFromCamera(new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -(((ev.clientY - r.top) / r.height) * 2 - 1)), cam);
    // área de clique um pouco maior que a esfera: testa a distância do raio ao centro
    let melhor = null, dMelhor = Infinity;
    const c = new THREE.Vector3();
    for (const m of malhas) {
      m.getWorldPosition(c);
      const d = raio.ray.distanceToPoint(c), prof = c.distanceTo(cam.position);
      if (d < m.userData.r * 1.9 + 0.05 && prof < dMelhor) { melhor = m; dMelhor = prof; }
    }
    return melhor;
  }
  const ouvintes = [];
  const ouvir = (alvo, tipo, fn, o) => { alvo.addEventListener(tipo, fn, o); ouvintes.push(() => alvo.removeEventListener(tipo, fn, o)); };
  ouvir(canvas, 'pointerdown', (ev) => { arrastando = true; moveu = 0; ult = [ev.clientX, ev.clientY]; alvoYaw = alvoPitch = null; canvas.setPointerCapture?.(ev.pointerId); canvas.classList.add('arrasta'); });
  ouvir(canvas, 'pointermove', (ev) => {
    if (arrastando) {
      const dx = ev.clientX - ult[0], dy = ev.clientY - ult[1];
      ult = [ev.clientX, ev.clientY]; moveu += Math.abs(dx) + Math.abs(dy);
      yaw += dx * 0.008; vy = dx * 0.008;
      pitch = THREE.MathUtils.clamp(pitch + dy * 0.006, -1.2, 1.2);
      return;
    }
    const m = achar(ev), id = m?.userData.no.id || null;
    if (id !== sobre) { sobre = id; aplicarFoco(); canvas.classList.toggle('sobre', !!id); aoPassar?.(m?.userData.no || null); }
  });
  const soltar = (ev) => {
    if (!arrastando) return;
    arrastando = false; canvas.classList.remove('arrasta');
    if (moveu < 5) { const m = achar(ev); if (m) aoClicar?.(m.userData.no); }
  };
  ouvir(canvas, 'pointerup', soltar);
  ouvir(canvas, 'pointercancel', () => { arrastando = false; canvas.classList.remove('arrasta'); });
  ouvir(canvas, 'pointerleave', () => { if (sobre) { sobre = null; aplicarFoco(); canvas.classList.remove('sobre'); aoPassar?.(null); } });

  // ---------------------------------------------------------------- laço
  const relogio = new THREE.Clock(), v = new THREE.Vector3();
  let rodando = false, raf = 0;
  function projetar(p) { v.copy(p).applyMatrix4(mundo.matrixWorld); const z = v.z; v.project(cam); return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, z }; }
  function quadro() {
    if (destruido || !visivel) { rodando = false; return; }
    const dt = Math.min(relogio.getDelta(), 0.05);
    if (alvoYaw !== null) {
      yaw += (alvoYaw - yaw) * Math.min(1, dt * 4); pitch += (alvoPitch - pitch) * Math.min(1, dt * 4);
      if (Math.abs(alvoYaw - yaw) < 0.002) alvoYaw = alvoPitch = null;
    } else if (!arrastando) {
      parado = sobre || fixo ? 0 : Math.min(1, parado + dt * 0.6);
      vy *= 0.92;
      yaw += vy * (1 - parado) + (reduz ? 0 : 0.07 * dt * parado);
    }
    mundo.rotation.set(pitch, yaw, 0);
    mundo.updateMatrixWorld();
    malhas.forEach((m) => { const s = m.userData.r * m.userData.s; if (Math.abs(m.scale.x - s) > 1e-4) m.scale.setScalar(m.scale.x + (s - m.scale.x) * Math.min(1, dt * 10)); });
    renderer.render(cena, cam);
    rot.forEach((r) => {
      const p = projetar(r.p), frente = THREE.MathUtils.smoothstep(p.z, -3.6, 2.2);
      r.d.style.transform = `translate(-50%, -50%) translate(${p.x.toFixed(1)}px, ${(p.y + r.dy).toFixed(1)}px)`;
      r.d.style.opacity = ((0.25 + 0.75 * frente) * (r.fraco ? 0.35 : 1)).toFixed(2);
    });
    const alvo = sobre || fixo;
    if (alvo && porId[alvo]) {
      const p = projetar(pos[alvo]), n = porId[alvo].userData.no;
      if (dica.dataset.id !== alvo) { dica.dataset.id = alvo; dica.innerHTML = ''; dica.append(n.nome.split('/').pop()); const sm = document.createElement('small'); sm.textContent = `${viz[alvo]?.size || 0} ligações`; dica.append(sm); }
      dica.hidden = false;
      const lw = dica.offsetWidth, x = Math.min(Math.max(p.x - lw / 2, 4), w - lw - 4), y = p.y - 34 < 4 ? p.y + 16 : p.y - 34;
      dica.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    } else dica.hidden = true;
    raf = requestAnimationFrame(quadro);
  }
  function ligar() { if (rodando || destruido) return; rodando = true; relogio.getDelta(); raf = requestAnimationFrame(quadro); }

  const ro = new ResizeObserver(medir); ro.observe(el);
  const io = new IntersectionObserver((es) => { visivel = es[es.length - 1].isIntersecting; if (visivel) ligar(); }); io.observe(el);
  const mo = new MutationObserver(() => { if (!destruido) { reduz = lerReduz(); tema = lerTema(el); pintar(); } });
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema', 'data-movimento', 'class', 'style'] });
  const mqr = matchMedia('(prefers-reduced-motion: reduce)');
  ouvir(mqr, 'change', () => { reduz = lerReduz(); });

  medir(); pintar(); ligar();

  return {
    destruir() {
      if (destruido) return;
      destruido = true;
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect(); mo.disconnect();
      ouvintes.forEach((f) => f());
      geo.dispose(); gElos.dispose(); gDestaque.dispose(); mElos.dispose(); mDestaque.dispose();
      malhas.forEach((m) => m.material.dispose());
      renderer.dispose(); renderer.forceContextLoss?.();
      canvas.remove(); rotulos.remove();
    },
    // gira até o nó ficar de frente e o mantém destacado (null solta)
    focar(id) {
      fixo = id && porId[id] ? id : null;
      aplicarFoco();
      if (!fixo) return;
      const p = pos[fixo];
      let y = -Math.atan2(p.x, p.z);
      while (y - yaw > Math.PI) y -= 2 * Math.PI;
      while (y - yaw < -Math.PI) y += 2 * Math.PI;
      alvoYaw = y; alvoPitch = THREE.MathUtils.clamp(Math.atan2(p.y, Math.hypot(p.x, p.z)), -1.2, 1.2);
      if (reduz) { yaw = alvoYaw; pitch = alvoPitch; alvoYaw = alvoPitch = null; }
    },
  };
}
