// LifeOS v2 — os componentes 3D: esfera (a versão antiga do widget da Memória; hoje só no tres-demo.html), skyline (hábitos,
// estilo GitHub Skyline), pipeline (o grafo de etapas de uma execução) e galáxia (o widget da Memória, no fim do arquivo).
// Cada função monta um canvas que preenche `el` e devolve uma API. Sem estado global: várias instâncias convivem.
// Tema: lê as variáveis CSS (--bg, --fg, --marca, --sucesso…) e relê quando <html data-tema> muda.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

// ------------------------------------------------------------------ tema
const PADRAO = {
  escuro: { bg: '#0d1117', 'bg-sutil': '#161b22', 'bg-inset': '#010409', borda: '#30363d', fg: '#e6edf3', 'fg-suave': '#9198a1', 'fg-fraco': '#6e7681',
    marca: '#ff6a2b', link: '#4493f8', sucesso: '#3fb950', atencao: '#d29922', perigo: '#f85149', feito: '#a371f7', neutro: '#6e7681' },
  claro: { bg: '#ffffff', 'bg-sutil': '#f6f8fa', 'bg-inset': '#eff2f5', borda: '#d1d9e0', fg: '#1f2328', 'fg-suave': '#59636e', 'fg-fraco': '#818b98',
    marca: '#d4500f', link: '#0969da', sucesso: '#1a7f37', atencao: '#9a6700', perigo: '#d1242f', feito: '#8250df', neutro: '#818b98' },
};
function corCss(txt) {
  // "rgb(13, 17, 23)" | "rgba(…)" | "color(srgb r g b / a)" → THREE.Color (ou null)
  let m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/.exec(txt);
  if (m) return new THREE.Color().setRGB(+m[1] / 255, +m[2] / 255, +m[3] / 255, THREE.SRGBColorSpace);
  m = /color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/.exec(txt);
  if (m) return new THREE.Color().setRGB(+m[1], +m[2], +m[3], THREE.SRGBColorSpace);
  return null;
}
function lerTema(el) {
  const raiz = document.documentElement;
  const sonda = document.createElement('span');
  sonda.style.cssText = 'position:absolute;width:0;height:0;visibility:hidden;pointer-events:none';
  el.append(sonda);
  const ler = (nome, reserva) => {
    sonda.style.color = '';
    sonda.style.color = `var(--${nome}, ${reserva})`;
    return corCss(getComputedStyle(sonda).color) || new THREE.Color(reserva);
  };
  let claro = raiz.dataset.tema === 'claro';
  if (!raiz.dataset.tema) { const bg = ler('bg', '#0d1117'); claro = bg.r * 0.3 + bg.g * 0.59 + bg.b * 0.11 > 0.35; }
  const base = PADRAO[claro ? 'claro' : 'escuro'];
  const t = { claro };
  for (const k of Object.keys(base)) t[k.replace('-s', 'S').replace('-i', 'I').replace('-f', 'F')] = ler(k, base[k]);
  sonda.remove();
  return t; // { claro, bg, bgSutil, bgInset, borda, fg, fgSuave, fgFraco, marca, link, sucesso, atencao, perigo, feito, neutro }
}
const mix = (a, b, t) => a.clone().lerp(b, t);
// mistura no espaço sRGB (o que o olho espera ao misturar cores do tema)
const mixS = (a, b, t) => a.clone().convertLinearToSRGB().lerp(b.clone().convertLinearToSRGB(), t).convertSRGBToLinear();
const css = (c) => '#' + c.getHexString();

// ------------------------------------------------------------------ estilo dos rótulos (uma vez por documento)
function injetarEstilo() {
  if (document.getElementById('t3-estilo')) return;
  const s = document.createElement('style');
  s.id = 't3-estilo';
  s.textContent = `
    .t3-canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: pan-y; outline: none; }
    .t3-rotulos { position: absolute; inset: 0; overflow: hidden; pointer-events: none; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif; }
    .t3-no { position: absolute; left: 0; top: 0; will-change: transform; color: var(--fg, #e6edf3); line-height: 1.25; white-space: nowrap; }
    .t3-no b { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; white-space: normal; font-weight: 600; overflow: hidden; }
    .t3-no small { display: block; font-size: .86em; color: var(--fg-suave, #9198a1); font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; }
    .t3-g { position: absolute; left: 0; top: 0; will-change: transform; display: grid; place-items: center; }
    .t3-g svg { width: 62%; height: 62%; display: block; }
    .sem-3d::after { content: '3D indisponível neste navegador'; position: absolute; inset: 0; display: grid; place-items: center; font-size: 12px; color: var(--fg-suave, #9198a1); }
  `;
  document.head.append(s);
}

// ------------------------------------------------------------------ base comum: renderer, tamanho, tema, laço, limpeza
const NULA = { destruir() {}, pulso() {}, atualizar() {}, focar() {}, filtrar() {}, zoom() {}, recentrar() {}, tela() { return null; }, corpos: [] }; // sem WebGL: os mesmos métodos, sem fazer nada
function base(el) {
  injetarEstilo();
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
  const canvas = document.createElement('canvas');
  canvas.className = 't3-canvas';
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch (err) {
    el.classList.add('sem-3d');
    return null;
  }
  renderer.setClearColor(0x000000, 0);
  el.append(canvas);
  const b = {
    el, canvas, renderer, w: 1, h: 1, dpr: 1, tema: lerTema(el),
    reduz: matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.movimento === 'parado',
    aoTamanho: null, aoTema: null, aoQuadro: null, destruido: false, visivel: true,
  };
  const limpar = [];
  const ouvir = (alvo, tipo, fn, o) => { alvo.addEventListener(tipo, fn, o); limpar.push(() => alvo.removeEventListener(tipo, fn, o)); };
  b.ouvir = ouvir;

  function medir() {
    b.w = Math.max(1, el.clientWidth); b.h = Math.max(1, el.clientHeight);
    b.dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(b.dpr);
    renderer.setSize(b.w, b.h, false);
    b.aoTamanho?.();
  }
  const ro = new ResizeObserver(medir); ro.observe(el);
  const io = new IntersectionObserver((es) => { b.visivel = es[es.length - 1].isIntersecting; if (b.visivel) ligar(); }); io.observe(el);
  const trocarTema = () => { if (b.destruido) return; b.tema = lerTema(el); b.aoTema?.(); };
  const mqr = matchMedia('(prefers-reduced-motion: reduce)');
  const lerReduz = () => { b.reduz = mqr.matches || document.documentElement.dataset.movimento === 'parado'; };
  const mo = new MutationObserver((ms) => { if (ms.some((m) => m.attributeName === 'data-movimento')) lerReduz(); if (ms.some((m) => m.attributeName !== 'data-movimento')) trocarTema(); });
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema', 'data-movimento', 'class', 'style'] });
  const mq = matchMedia('(prefers-color-scheme: dark)');
  ouvir(mq, 'change', trocarTema);
  ouvir(mqr, 'change', lerReduz);

  const relogio = new THREE.Clock();
  let rodando = false, raf = 0;
  function quadro() {
    if (b.destruido || !b.visivel) { rodando = false; return; }
    const dt = Math.min(relogio.getDelta(), 0.05);
    b.aoQuadro?.(dt, relogio.elapsedTime);
    raf = requestAnimationFrame(quadro);
  }
  function ligar() { if (rodando || b.destruido) return; rodando = true; relogio.getDelta(); raf = requestAnimationFrame(quadro); }
  b.iniciar = () => { medir(); ligar(); };
  b.destruir = () => {
    if (b.destruido) return;
    b.destruido = true;
    cancelAnimationFrame(raf);
    ro.disconnect(); io.disconnect(); mo.disconnect();
    limpar.forEach((f) => f());
    renderer.dispose();
    renderer.forceContextLoss?.();
    canvas.remove();
  };
  // ponteiro → coordenadas normalizadas (-1..1) para o raycaster
  b.ndc = (ev) => { const r = canvas.getBoundingClientRect(); return new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -(((ev.clientY - r.top) / r.height) * 2 - 1)); };
  b.px = (v, cam) => { const p = v.clone().project(cam); return { x: (p.x + 1) / 2 * b.w, y: (1 - p.y) / 2 * b.h }; };
  return b;
}
function descartar(obj) {
  obj.traverse((o) => {
    o.geometry?.dispose();
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    ms.forEach((m) => { m.map?.dispose(); m.dispose(); });
  });
}

// ================================================================== 1 · ESFERA
const VERT = /* glsl */`
  attribute vec3 cE; attribute vec3 cC; attribute float sz; attribute float seed;
  uniform float uClaro, uPx, uT, uA, uIsRing, uHi, uMov;
  varying vec3 vC; varying float vA;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vec3 cen = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    float sc = length(modelMatrix[0].xyz);
    float nz = clamp((w.z - cen.z) / max(sc, 1.0), -1.0, 1.0);
    float front = mix(0.28, 1.0, smoothstep(-1.0, 0.85, nz));
    if (uIsRing > 0.5) front = mix(0.35, 1.0, smoothstep(-0.6, 0.6, nz));
    float tw = 0.82 + 0.18 * sin(uT * 2.2 + seed * 40.0) * uMov;
    vC = mix(cE, cC, uClaro) * (1.0 + uHi * 0.35 * (1.0 - uClaro));
    vA = mix(front, 0.5 + 0.5 * front, uClaro) * tw * uA;
    gl_Position = projectionMatrix * viewMatrix * w;
    gl_PointSize = sz * uPx * mix(0.7, 1.0, front) * mix(1.0, 1.1, uClaro);
  }`;
const FRAG = /* glsl */`
  uniform float uClaro;
  varying vec3 vC; varying float vA;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float pt = smoothstep(0.5, mix(0.12, 0.34, uClaro), d);
    gl_FragColor = vec4(vC, pt * vA);
  }`;
function fibonacci(n) {
  const out = [], g = Math.PI * (3 - Math.sqrt(5));
  for (let i = 0; i < n; i++) {
    const y = 1 - (i / (n - 1)) * 2, r = Math.sqrt(1 - y * y), t = g * i;
    out.push([Math.cos(t) * r, y, Math.sin(t) * r]);
  }
  return out;
}
const cor = (h) => new THREE.Color(h);

/**
 * A esfera de partículas do LifeOS. opts: { paleta: 'laranja' | 'branca', anel: true, tamanho: 1 (fração do espaço) }
 * API: { destruir(), pulso() }
 */
export function esfera(el, opts = {}) {
  const b = base(el);
  if (!b) return NULA;
  const { paleta = 'laranja', anel: comAnel = true, tamanho = 1 } = opts;
  const scene = new THREE.Scene();
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -4000, 4000);
  cam.position.z = 1000;

  const uni = { uClaro: { value: 0 }, uPx: { value: 1 }, uT: { value: 0 }, uA: { value: 1 }, uIsRing: { value: 0 }, uHi: { value: 0 }, uMov: { value: 1 } };
  const mats = [];
  const mat = (extra = {}) => {
    const m = new THREE.ShaderMaterial({ uniforms: { ...uni, ...extra }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    mats.push(m);
    return m;
  };
  const pontos = (n, fn, extra, ganho = 1) => { // ganho: brilho no tema escuro (aditivo satura fácil)
    const pos = new Float32Array(n * 3), cE = new Float32Array(n * 3), cC = new Float32Array(n * 3), sz = new Float32Array(n), seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const p = fn(i);
      pos.set(p.p, i * 3); // as cores saem como no hex (o shader escreve direto no framebuffer)
      p.e.clone().convertLinearToSRGB().multiplyScalar(ganho).toArray(cE, i * 3); p.c.clone().convertLinearToSRGB().toArray(cC, i * 3); sz[i] = p.s; seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('cE', new THREE.BufferAttribute(cE, 3));
    g.setAttribute('cC', new THREE.BufferAttribute(cC, 3));
    g.setAttribute('sz', new THREE.BufferAttribute(sz, 1));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    return new THREE.Points(g, mat(extra));
  };

  // cores: escuro (aditivo, claras) e claro (mistura normal, escuras e saturadas)
  const branco = cor('#f4efe8'), laranja = cor('#ff6a2b'), azul = cor('#3fb6ff'), ouro = cor('#ffc94a');
  const tinta = cor('#3b434d'), brasaC = cor('#b23a0e'), laranjaC = cor('#e25a10'), azulC = cor('#0969da'), ouroC = cor('#b45309');
  const R = () => Math.random();

  // --- casca (a quantidade de pontos acompanha o tamanho do espaço)
  const dim = Math.min(el.clientWidth / 2.8, el.clientHeight / 2.12) * tamanho || 120;
  const NP = Math.round(Math.max(2200, Math.min(12000, dim * dim * 0.3)));
  const pts = fibonacci(NP);
  const shell = pontos(pts.length, (i) => {
    const [x, y, z] = pts[i];
    const lado = x * 0.9 + z * 0.45;
    let e, c;
    if (paleta === 'branca') {
      e = branco.clone().multiplyScalar(0.55 + 0.45 * (1 - Math.abs(y) * 0.4));
      c = mix(tinta, cor('#6e7781'), R() * 0.6);
    } else {
      e = mix(cor('#e2531a'), cor('#ff8a45'), R());
      if (R() < 0.22) e = mix(e, branco, 0.75);
      e.multiplyScalar(0.75 + 0.45 * R());
      if (lado > 0.72) e = mix(e, R() < 0.6 ? azul : ouro, Math.min(1, (lado - 0.72) * 4));
      c = mix(brasaC, laranjaC, R());
      if (R() < 0.18) c = mix(c, tinta, 0.8);
      if (lado > 0.72) c = mix(c, R() < 0.6 ? azulC : ouroC, Math.min(1, (lado - 0.72) * 4));
    }
    return { p: [x, y, z], e, c, s: 2.6 + R() * 1.6 };
  }, undefined, 0.82);

  // --- núcleo: bola de pontos, mais densa na borda dela
  const NC = Math.round(Math.max(1100, Math.min(4200, NP * 0.42)));
  const core = pontos(NC, (i) => {
    const th = Math.acos(2 * R() - 1), ph = 2 * Math.PI * R();
    const r = i < NC * 0.62 ? 0.9 + R() * 0.1 : Math.pow(R(), 0.8) * 0.85;
    const p = [Math.sin(th) * Math.cos(ph) * r, Math.cos(th) * r, Math.sin(th) * Math.sin(ph) * r];
    let e, c;
    if (paleta === 'branca') {
      e = (r > 0.88 ? mix(laranja, cor('#ffb37a'), R() * 0.5) : mix(branco, laranja, Math.min(1, r * 1.3))).multiplyScalar(r > 0.88 ? 0.95 + R() * 0.4 : 1.1);
      c = r > 0.88 ? mix(laranjaC, brasaC, R()) : mix(cor('#7c2d12'), laranjaC, R() * 0.6);
    } else {
      e = mix(branco, ouro, R() * 0.25).multiplyScalar(0.45 + R() * 0.4);
      c = r > 0.88 ? mix(brasaC, laranjaC, R()) : mix(cor('#7c2d12'), cor('#c2410c'), R());
    }
    return { p, e, c, s: 2.4 + R() * 2.6 * (1 - r * 0.35) };
  }, undefined, paleta === 'branca' ? 0.7 : 0.36);

  // --- brilho do centro (no claro vira um halo laranja suave, sem aditivo)
  const glowMat = new THREE.ShaderMaterial({
    uniforms: { uA: uni.uA, uClaro: uni.uClaro, uBranca: { value: paleta === 'branca' ? 1 : 0 } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `varying vec2 vU; uniform float uA, uClaro, uBranca;
      void main(){ float d = length(vU - 0.5) * 2.0; float g = exp(-d * d * 7.0);
        vec3 e = mix(vec3(1.0,0.9,0.75), vec3(1.0,0.55,0.25), uBranca) * g + vec3(1.0) * exp(-d*d*40.0) * 0.9;
        vec3 c = vec3(0.92, 0.36, 0.06);
        gl_FragColor = mix(vec4(e, g * 0.75 * uA), vec4(c, g * 0.55 * uA), uClaro); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  mats.push(glowMat);
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 1.4), glowMat);

  // --- anel orbital
  const K = 220;
  const ringUni = { uIsRing: { value: 1 } };
  const ring = pontos(K, (i) => {
    const t = (i / K) * Math.PI * 2, k = (Math.cos(t) + 1) / 2;
    return {
      p: [Math.cos(t), 0, Math.sin(t)],
      e: k < 0.5 ? mix(ouro, cor('#ffe08a'), R() * 0.5) : mix(azul, cor('#bfe8ff'), R() * 0.4),
      c: k < 0.5 ? mix(ouroC, cor('#d97706'), R() * 0.5) : mix(azulC, cor('#218bff'), R() * 0.4),
      s: 2.6 + R() * 1.8,
    };
  }, ringUni);
  ring.visible = comAnel;

  const raiz = new THREE.Group(), giro = new THREE.Group(), anel = new THREE.Group();
  giro.add(shell, core);
  anel.add(ring);
  raiz.add(glow, giro, anel);
  scene.add(raiz);
  const NUC = paleta === 'branca' ? 0.5 : 0.3, RING_R = 1.32;
  core.scale.setScalar(NUC);
  glow.scale.setScalar(NUC * 1.25);
  anel.rotation.set(0.2, 0, -0.1);
  anel.scale.setScalar(RING_R);

  let raio = 100;
  b.aoTamanho = () => {
    cam.left = -b.w / 2; cam.right = b.w / 2; cam.top = b.h / 2; cam.bottom = -b.h / 2;
    cam.updateProjectionMatrix();
    const margem = comAnel ? RING_R + 0.08 : 1.06;
    raio = Math.max(8, Math.min(b.w / (2 * margem), b.h / 2.12) * tamanho);
    raiz.scale.setScalar(raio);
    uni.uPx.value = b.dpr * Math.max(0.55, Math.min(1.4, raio / 160));
  };
  b.aoTema = () => {
    const claro = b.tema.claro;
    uni.uClaro.value = claro ? 1 : 0;
    mats.forEach((m) => { m.blending = claro ? THREE.NormalBlending : THREE.AdditiveBlending; m.needsUpdate = true; });
  };
  b.aoTema();

  // cursor, arrasto, giro
  let rotY = 0, velY = 0.0028, tiltX = 0.18, tiltY = 0, hi = 0, hiAlvo = 0, arrasto = null;
  const mouse = { x: 0, y: 0 };
  b.ouvir(window, 'pointermove', (e) => {
    const r = b.canvas.getBoundingClientRect();
    mouse.x = Math.max(-1.5, Math.min(1.5, (e.clientX - (r.left + r.width / 2)) / Math.max(r.width, 300)));
    mouse.y = Math.max(-1.5, Math.min(1.5, (e.clientY - (r.top + r.height / 2)) / Math.max(r.height, 300)));
  }, { passive: true });
  b.ouvir(b.canvas, 'pointerdown', (e) => { arrasto = { x: e.clientX, y: e.clientY, r: rotY, t: tiltX }; b.canvas.setPointerCapture(e.pointerId); b.canvas.style.cursor = 'grabbing'; });
  b.ouvir(b.canvas, 'pointermove', (e) => {
    if (!arrasto) return;
    rotY = arrasto.r + (e.clientX - arrasto.x) * 0.008;
    tiltX = Math.max(-0.9, Math.min(0.9, arrasto.t + (e.clientY - arrasto.y) * 0.006));
  });
  const soltar = () => { arrasto = null; b.canvas.style.cursor = 'grab'; };
  b.ouvir(b.canvas, 'pointerup', soltar);
  b.ouvir(b.canvas, 'pointercancel', soltar);
  b.ouvir(b.canvas, 'pointerenter', () => { hiAlvo = 1; });
  b.ouvir(b.canvas, 'pointerleave', () => { hiAlvo = 0; });
  b.canvas.style.cursor = 'grab';

  b.aoQuadro = (dt, t) => {
    const mov = b.reduz ? 0 : 1;
    uni.uT.value = t; uni.uMov.value = mov;
    hi += (hiAlvo - hi) * 0.08; uni.uHi.value = hi;
    if (!arrasto) rotY += velY * mov;
    velY += (0.0028 - velY) * 0.03;
    tiltY += (mouse.x * 0.25 * mov - tiltY) * 0.04;
    giro.rotation.set(tiltX + mouse.y * 0.15 * mov, rotY + tiltY, 0);
    ring.rotation.y = -t * 0.12 * mov;
    b.renderer.render(scene, cam);
  };
  b.iniciar();
  return {
    destruir() { b.destruir(); descartar(scene); },
    pulso() { if (!b.reduz) velY += 0.05; },
  };
}

// ================================================================== 2 · SKYLINE
/**
 * Gráfico de contribuições em 3D. semanas: [[v0..v6], …] com valores 0–1.
 * aoPassar({ semana, dia, valor, x, y }) ao passar numa barra (x, y em px de `el`, no topo da barra); aoPassar(null) ao sair.
 * API: { destruir(), atualizar(semanas) }
 */
export function skyline(el, { semanas = [], aoPassar } = {}) {
  const b = base(el);
  if (!b) return NULA;
  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 600);
  const amb = new THREE.AmbientLight(0xffffff, 1);
  const sol = new THREE.DirectionalLight(0xffffff, 1);
  const contra = new THREE.DirectionalLight(0xffffff, 0.4);
  sol.position.set(-6, 14, 9); contra.position.set(8, 5, -6);
  scene.add(amb, sol, contra);
  const pivo = new THREE.Group();
  scene.add(pivo);

  const CEL = 0.8, ELEV = 0.52;
  let N = 0, inst = null, placa = null, borda = null, dados = [], alt = [], alvo = [], hMax = 5, nasc = 0, sobre = -1;
  let rotBase = -0.5, rotY = -0.5, dist = 40, arrasto = null, parado = 0;
  const m4 = new THREE.Matrix4(), v3 = new THREE.Vector3(), q = new THREE.Quaternion(), esc = new THREE.Vector3(), c = new THREE.Color();
  const caixa = new THREE.BoxGeometry(1, 1, 1); caixa.translate(0, 0.5, 0);

  const altura = (v) => (v <= 0 ? 0.12 : 0.3 + v * hMax);
  function corBarra(v, realce) {
    const t = b.tema;
    if (v <= 0) c.copy(t.claro ? mixS(t.bgInset, t.borda, 0.55) : mixS(t.bgSutil, t.fg, 0.12));
    else { c.copy(mixS(mixS(t.bg, t.marca, t.claro ? 0.3 : 0.24), t.marca, Math.pow(v, 1.15))); if (!t.claro && v > 0.8) c.lerp(cor('#ffb38a'), (v - 0.8) * 1.6); }
    if (realce) c.lerp(t.claro ? cor('#000000') : cor('#ffffff'), t.claro ? 0.22 : 0.3);
    return c;
  }
  function pintar() {
    if (!inst) return;
    for (let i = 0; i < N * 7; i++) inst.setColorAt(i, corBarra(dados[i], i === sobre));
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    const t = b.tema;
    placa.material.color.copy(t.claro ? mixS(t.bgSutil, t.borda, 0.5) : mixS(t.bgSutil, t.borda, 0.55));
    borda.material.color.copy(t.claro ? mixS(t.borda, t.fg, 0.2) : mixS(t.borda, t.fg, 0.12));
    amb.intensity = t.claro ? 1.9 : 1.5; sol.intensity = t.claro ? 1.25 : 2.2; contra.intensity = t.claro ? 0.4 : 0.7;
  }
  function posicao(i, out) { const s = Math.floor(i / 7), d = i % 7; return out.set(s - (N - 1) / 2, 0, d - 3); }
  function construir(sem) {
    if (inst) { pivo.remove(inst, placa, borda); inst.dispose(); placa.geometry.dispose(); placa.material.dispose(); borda.geometry.dispose(); borda.material.dispose(); }
    N = sem.length;
    dados = sem.flatMap((w) => Array.from({ length: 7 }, (_, d) => Math.max(0, Math.min(1, +w[d] || 0))));
    hMax = Math.max(3, Math.min(6.5, N * 0.2));
    alt = dados.map(() => 0); alvo = dados.map(altura);
    inst = new THREE.InstancedMesh(caixa, new THREE.MeshLambertMaterial({ color: 0xffffff }), Math.max(1, N * 7));
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const pg = new THREE.BoxGeometry(N + 1.1, 0.34, 8.1); pg.translate(0, -0.17, 0);
    placa = new THREE.Mesh(pg, new THREE.MeshLambertMaterial({ color: 0x888888 }));
    borda = new THREE.LineSegments(new THREE.EdgesGeometry(pg), new THREE.LineBasicMaterial({ color: 0x888888 }));
    pivo.add(placa, inst, borda);
    nasc = 0; sobre = -1;
    pintar(); enquadrar();
  }
  // enquadra pelos cantos da caixa do gráfico, na rotação de repouso (com folga para o balanço)
  const cantos = [];
  function mirar() {
    const alvoY = hMax * 0.2;
    cam.position.set(0, alvoY + Math.sin(ELEV) * dist, Math.cos(ELEV) * dist);
    cam.lookAt(0, alvoY, 0);
    cam.updateMatrixWorld(true);
  }
  function folga() {
    const hx = (N + 1.1) / 2, hz = 4.05, r = new THREE.Matrix4().makeRotationY(rotBase);
    let mx = 0;
    cantos.length = 0;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) for (const y of [-0.34, hMax + 0.5]) cantos.push(new THREE.Vector3(sx * hx, y, sz * hz));
    cantos.forEach((cn) => { const p = cn.applyMatrix4(r).project(cam); mx = Math.max(mx, Math.abs(p.x), Math.abs(p.y)); });
    return mx;
  }
  function enquadrar() {
    cam.aspect = b.w / b.h;
    cam.updateProjectionMatrix();
    for (let it = 0; it < 6; it++) { mirar(); dist *= folga() / 0.96; }
    mirar();
  }
  b.aoTamanho = enquadrar;
  b.aoTema = pintar;

  // ponteiro: passar (raycast) e arrastar (gira em Y)
  const raio = new THREE.Raycaster();
  function passar(ev) {
    if (!inst) return;
    raio.setFromCamera(b.ndc(ev), cam);
    inst.boundingSphere = null; // as barras mudam de altura
    const hit = raio.intersectObject(inst)[0];
    const novo = hit ? hit.instanceId : -1;
    if (novo !== sobre) { sobre = novo; pintar(); if (sobre < 0) aoPassar?.(null); }
    b.canvas.style.cursor = arrasto ? 'grabbing' : sobre >= 0 ? 'pointer' : 'grab';
  }
  b.ouvir(b.canvas, 'pointerdown', (e) => { arrasto = { x: e.clientX, r: rotBase }; b.canvas.setPointerCapture(e.pointerId); });
  b.ouvir(b.canvas, 'pointermove', (e) => {
    if (arrasto) { rotBase = arrasto.r + (e.clientX - arrasto.x) * 0.008; rotY = rotBase; parado = 0; }
    passar(e);
  });
  const soltar = () => { arrasto = null; };
  b.ouvir(b.canvas, 'pointerup', soltar);
  b.ouvir(b.canvas, 'pointercancel', soltar);
  b.ouvir(b.canvas, 'pointerleave', () => { if (sobre >= 0) { sobre = -1; pintar(); aoPassar?.(null); } });
  b.canvas.style.cursor = 'grab';

  b.aoQuadro = (dt, t) => {
    if (!inst) return;
    nasc += dt;
    // balanço suave quando ninguém mexe
    if (!arrasto && sobre < 0 && !b.reduz) parado += dt;
    const alvoRot = rotBase + (b.reduz ? 0 : Math.sin(parado * 0.35) * 0.16);
    rotY += (alvoRot - rotY) * 0.08;
    pivo.rotation.y = rotY;
    if (arrasto) { dist += (dist * folga() / 0.96 - dist) * 0.12; mirar(); } // girou: reenquadra aos poucos
    const k = 1 - Math.pow(0.002, dt);
    for (let i = 0; i < N * 7; i++) {
      const s = Math.floor(i / 7);
      const destino = (b.reduz || nasc > s * 0.018 + (i % 7) * 0.012) ? alvo[i] + (i === sobre ? 0.45 : 0) : 0.02;
      alt[i] = b.reduz ? destino : alt[i] + (destino - alt[i]) * k;
      posicao(i, v3);
      esc.set(CEL, Math.max(0.02, alt[i]), CEL);
      inst.setMatrixAt(i, m4.compose(v3, q, esc));
    }
    inst.instanceMatrix.needsUpdate = true;
    b.renderer.render(scene, cam);
    if (sobre >= 0 && aoPassar) {
      posicao(sobre, v3); v3.y = alt[sobre]; v3.applyMatrix4(pivo.matrixWorld);
      const p = b.px(v3, cam);
      aoPassar({ semana: Math.floor(sobre / 7), dia: sobre % 7, valor: dados[sobre], x: p.x, y: p.y });
    }
  };
  construir(semanas);
  b.iniciar();
  return {
    destruir() { b.destruir(); descartar(scene); caixa.dispose(); },
    atualizar(sem = []) {
      if (b.destruido) return;
      if (sem.length !== N) { construir(sem); return; }
      dados = sem.flatMap((w) => Array.from({ length: 7 }, (_, d) => Math.max(0, Math.min(1, +w[d] || 0))));
      alvo = dados.map(altura);
      pintar();
    },
  };
}

// ================================================================== 3 · PIPELINE
const GLIFOS = {
  feito: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 8.4 6.6 11.4 12.6 4.9"/></svg>',
  erro: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>',
  aguardando: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 4.5v7M10 4.5v7"/></svg>',
  fila: '<svg viewBox="0 0 16 16" fill="currentColor"><circle cx="8" cy="8" r="2.4"/></svg>',
  rodando: '',
};
function retArred(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
function texturaHalo() {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128;
  const g = cv.getContext('2d'), gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(cv);
}

/**
 * Grafo de etapas em 3D. etapas: [{ id, nome, estado: 'feito'|'rodando'|'fila'|'erro'|'aguardando', dur?, deps: [ids] }]
 * aoClicar(id) ao clicar num nó. API: { destruir(), atualizar(etapas), focar(id) }
 */
export function pipeline(el, { etapas = [], aoClicar } = {}) {
  const b = base(el);
  if (!b) return NULA;
  const rot = document.createElement('div');
  rot.className = 't3-rotulos';
  el.append(rot);

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 400);
  const amb = new THREE.AmbientLight(0xffffff, 1.6);
  const sol = new THREE.DirectionalLight(0xffffff, 1.4);
  sol.position.set(-4, 6, 10);
  scene.add(amb, sol);
  const plano = new THREE.Group();   // o "tampo" inclinado onde o grafo fica
  plano.rotation.order = 'YXZ';      // inclina primeiro, orbita depois: o eixo do grafo segue horizontal
  scene.add(plano);
  let conteudo = new THREE.Group();
  plano.add(conteudo);

  const LW = 3.15, LH = 1.2, LD = 0.26, DX = 4.0, DY = 1.78, LED = 0.2;
  const geoLaje = new THREE.ExtrudeGeometry(retArred(LW, LH, 0.2), { depth: LD, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 2, curveSegments: 8 });
  geoLaje.translate(0, 0, -LD / 2);
  const geoAro = new THREE.ExtrudeGeometry(retArred(LW + 0.11, LH + 0.11, 0.25), { depth: LD * 0.82, bevelEnabled: false, curveSegments: 8 });
  geoAro.translate(0, 0, -LD / 2 - 0.02);
  const geoLed = new THREE.CircleGeometry(LED, 28);
  const geoAnel = new THREE.TorusGeometry(LED * 1.02, 0.036, 8, 40, Math.PI * 1.45);
  const geoHalo = new THREE.PlaneGeometry(LW * 1.7, LH * 3.2);
  const geoGrao = new THREE.SphereGeometry(0.06, 10, 8);
  const geoPorta = new THREE.SphereGeometry(0.075, 12, 10);
  const texHalo = texturaHalo();

  let nos = new Map(), arestas = [], pulsos = [], estados = new Map(), foco = null, sobre = null;
  let largura = 1, alturaG = 1;
  const corDe = (estado) => ({ feito: b.tema.sucesso, rodando: b.tema.atencao, fila: b.tema.neutro, erro: b.tema.perigo, aguardando: b.tema.feito })[estado] || b.tema.neutro;

  function layout(lista) {
    const porId = new Map(lista.map((e) => [e.id, e])), prof = new Map();
    const p = (id, pilha = new Set()) => {
      if (prof.has(id)) return prof.get(id);
      if (pilha.has(id)) return 0; // ciclo: ignora
      pilha.add(id);
      const e = porId.get(id);
      const v = e && (e.deps || []).length ? 1 + Math.max(...e.deps.filter((d) => porId.has(d)).map((d) => p(d, pilha)), -1) : 0;
      prof.set(id, Math.max(0, v));
      return prof.get(id);
    };
    lista.forEach((e) => p(e.id));
    const cols = [];
    lista.forEach((e) => { (cols[prof.get(e.id)] ||= []).push(e.id); });
    const pos = new Map();
    const nc = cols.length;
    cols.forEach((ids, cI) => ids.forEach((id, k) => pos.set(id, { x: (cI - (nc - 1) / 2) * DX, y: ((ids.length - 1) / 2 - k) * DY })));
    largura = Math.max(0, nc - 1) * DX + LW;
    alturaG = (Math.max(1, ...cols.map((c) => c.length)) - 1) * DY + LH;
    return pos;
  }

  function construir(lista) {
    plano.remove(conteudo);
    conteudo.traverse((o) => { if (o.userData.proprio) { o.geometry?.dispose(); } o.material?.dispose?.(); });
    conteudo = new THREE.Group();
    plano.add(conteudo);
    pulsos = [];
    rot.innerHTML = '';
    const antigos = nos;
    nos = new Map(); arestas = [];
    const t = b.tema, pos = layout(lista);
    const corLaje = t.claro ? cor('#ffffff') : mixS(t.bgSutil, t.fg, 0.05);

    lista.forEach((e) => {
      const p = pos.get(e.id), cE = corDe(e.estado), g = new THREE.Group();
      g.position.set(p.x, p.y, 0);
      const selec = foco === e.id;
      const aro = new THREE.Mesh(geoAro, new THREE.MeshBasicMaterial({ color: selec ? t.marca : e.estado === 'fila' ? mixS(t.borda, t.fg, t.claro ? 0.12 : 0.1) : mixS(cE, t.bg, t.claro ? 0.1 : 0.2) }));
      const laje = new THREE.Mesh(geoLaje, new THREE.MeshLambertMaterial({ color: corLaje }));
      laje.userData.id = e.id;
      const led = new THREE.Mesh(geoLed, new THREE.MeshBasicMaterial({ color: e.estado === 'fila' ? mixS(t.neutro, corLaje, 0.55) : cE }));
      led.position.set(-LW / 2 + 0.47, 0, LD / 2 + 0.035);
      if (e.estado === 'rodando') led.scale.setScalar(0.42);
      const halo = new THREE.Mesh(geoHalo, new THREE.MeshBasicMaterial({ map: texHalo, transparent: true, depthWrite: false, color: t.claro && e.estado !== 'rodando' ? cor('#1f2328') : cE,
        blending: t.claro ? THREE.NormalBlending : THREE.AdditiveBlending, opacity: 0 }));
      halo.position.z = -LD / 2 - 0.12;
      g.add(halo, aro, laje, led);
      let anel = null;
      if (e.estado === 'rodando') {
        anel = new THREE.Mesh(geoAnel, new THREE.MeshBasicMaterial({ color: cE }));
        anel.position.copy(led.position); anel.position.z += 0.02;
        g.add(anel);
      }
      conteudo.add(g);
      // rótulo HTML: glifo sobre o LED + nome e duração
      const gl = document.createElement('span');
      gl.className = 't3-g';
      gl.innerHTML = GLIFOS[e.estado] || '';
      gl.style.color = t.claro ? '#ffffff' : css(e.estado === 'fila' ? t.fgSuave : t.bg);
      const tx = document.createElement('div');
      tx.className = 't3-no';
      tx.title = e.nome + (e.dur ? ' · ' + e.dur : '');
      tx.innerHTML = `<b></b><small></small>`;
      tx.firstChild.textContent = e.nome;
      tx.lastChild.textContent = e.dur || ({ rodando: 'rodando…', fila: 'na fila', aguardando: 'aguardando você', erro: 'falhou', feito: '' })[e.estado] || '';
      rot.append(gl, tx);
      const ant = antigos.get(e.id);
      nos.set(e.id, { e, g, laje, aro, led, halo, anel, gl, tx, p, sobe: ant?.sobe || 0, pop: 0 });
    });

    lista.forEach((e) => (e.deps || []).forEach((d) => {
      const A = pos.get(d), B = pos.get(e.id), de = nos.get(d);
      if (!A || !B || !de) return;
      const a = new THREE.Vector3(A.x + LW / 2 + 0.09, A.y, 0), z = new THREE.Vector3(B.x - LW / 2 - 0.09, B.y, 0);
      const k = Math.max(0.5, (z.x - a.x) * 0.55);
      const curva = new THREE.CubicBezierCurve3(a, new THREE.Vector3(a.x + k, a.y, -0.55), new THREE.Vector3(z.x - k, z.y, -0.55), z);
      const viva = de.e.estado === 'feito';
      const cA = viva ? mixS(e.estado === 'rodando' ? t.atencao : e.estado === 'fila' ? t.neutro : corDe(e.estado), t.bg, t.claro ? 0.25 : 0.35) : mixS(t.borda, t.fg, t.claro ? 0.15 : 0.1);
      const tubo = new THREE.Mesh(new THREE.TubeGeometry(curva, 36, viva ? 0.028 : 0.02, 6), new THREE.MeshBasicMaterial({ color: cA }));
      tubo.userData.proprio = true;
      const pa = new THREE.Mesh(geoPorta, new THREE.MeshBasicMaterial({ color: cA })), pz = pa.clone();
      pa.position.copy(a); pz.position.copy(z);
      conteudo.add(tubo, pa, pz);
      const graos = [];
      if (viva && e.estado !== 'erro') {
        const cG = e.estado === 'rodando' ? t.atencao : e.estado === 'feito' ? t.sucesso : e.estado === 'aguardando' ? t.feito : t.fgSuave;
        const mG = new THREE.MeshBasicMaterial({ color: cG });
        const n = e.estado === 'rodando' ? 4 : 2;
        for (let i = 0; i < n; i++) { const m = new THREE.Mesh(geoGrao, mG); conteudo.add(m); graos.push({ m, t: i / n }); }
      }
      arestas.push({ de: d, para: e.id, curva, graos, vel: e.estado === 'rodando' ? 0.62 : e.estado === 'feito' ? 0.16 : 0.24 });
    }));
    amb.intensity = t.claro ? 2.6 : 2.2; sol.intensity = t.claro ? 0.9 : 1.1;
    enquadrar();
  }

  // câmera: o grafo é um plano inclinado; arrasto orbita dentro de limites; o mouse dá paralaxe
  let rx0 = -0.44, ry0 = -0.16, rx = rx0, ry = ry0, dist = 30, arrasto = null, andou = false, pxU = 40;
  const mouse = { x: 0, y: 0 };
  function enquadrar() {
    cam.aspect = b.w / b.h;
    cam.updateProjectionMatrix();
    plano.rotation.set(rx0, ry0, 0);
    plano.updateMatrixWorld(true);
    const hx = largura / 2 + 0.35, hy = alturaG / 2 + 0.35, cantos = [];
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const z of [-0.6, 0.5]) cantos.push(new THREE.Vector3(sx * hx, sy * hy, z));
    dist = Math.max(dist, 6);
    for (let it = 0; it < 6; it++) {
      cam.position.set(0, 0, dist); cam.lookAt(0, 0, 0); cam.updateMatrixWorld(true);
      let mx = 0;
      cantos.forEach((cn) => { const p = cn.clone().applyMatrix4(plano.matrixWorld).project(cam); mx = Math.max(mx, Math.abs(p.x), Math.abs(p.y)); });
      dist = Math.max(4, dist * mx / 0.95);
    }
    cam.position.set(0, 0, dist); cam.lookAt(0, 0, 0);
    // px por unidade no centro (para o tamanho dos rótulos)
    const o = b.px(new THREE.Vector3(0, 0, 0), cam), u = b.px(new THREE.Vector3(1, 0, 0), cam);
    pxU = Math.abs(u.x - o.x);
  }
  b.aoTamanho = enquadrar;
  b.aoTema = () => construir([...nos.values()].map((n) => n.e));

  const raio = new THREE.Raycaster();
  function alvoDe(ev) {
    raio.setFromCamera(b.ndc(ev), cam);
    const hit = raio.intersectObjects([...nos.values()].map((n) => n.laje))[0];
    return hit ? hit.object.userData.id : null;
  }
  b.ouvir(b.canvas, 'pointerdown', (e) => { arrasto = { x: e.clientX, y: e.clientY, rx: rx0, ry: ry0 }; andou = false; b.canvas.setPointerCapture(e.pointerId); });
  b.ouvir(b.canvas, 'pointermove', (e) => {
    const r = b.canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1; mouse.y = ((e.clientY - r.top) / r.height) * 2 - 1;
    if (arrasto) {
      if (Math.hypot(e.clientX - arrasto.x, e.clientY - arrasto.y) > 5) andou = true;
      ry0 = Math.max(-0.75, Math.min(0.75, arrasto.ry + (e.clientX - arrasto.x) * 0.005));
      rx0 = Math.max(-0.95, Math.min(-0.08, arrasto.rx + (e.clientY - arrasto.y) * 0.005));
    }
    sobre = arrasto && andou ? null : alvoDe(e);
    b.canvas.style.cursor = arrasto && andou ? 'grabbing' : sobre ? 'pointer' : 'grab';
  });
  b.ouvir(b.canvas, 'pointerup', (e) => { const clicou = arrasto && !andou; arrasto = null; if (clicou) { const id = alvoDe(e); if (id) aoClicar?.(id); } });
  b.ouvir(b.canvas, 'pointercancel', () => { arrasto = null; });
  b.ouvir(b.canvas, 'pointerleave', () => { sobre = null; mouse.x = 0; mouse.y = 0; });
  b.canvas.style.cursor = 'grab';

  const v = new THREE.Vector3();
  b.aoQuadro = (dt, t) => {
    const mov = b.reduz ? 0 : 1;
    rx += (rx0 + mouse.y * 0.05 * mov - rx) * 0.1;
    ry += (ry0 + mouse.x * 0.07 * mov - ry) * 0.1;
    plano.rotation.set(rx, ry, 0);
    const claro = b.tema.claro;
    nos.forEach((n, id) => {
      const quer = (id === sobre ? 0.3 : 0) + (id === foco ? 0.16 : 0);
      n.sobe += (quer - n.sobe) * 0.18;
      n.pop = Math.max(0, n.pop - dt * 1.7);
      n.g.position.z = n.sobe;
      n.g.scale.setScalar(1 + Math.sin(Math.PI * n.pop) * 0.1);
      const pulsa = 0.5 + 0.5 * Math.sin(t * 3.2);
      if (n.e.estado === 'rodando') {
        n.halo.material.opacity = b.reduz ? 0.4 : (claro ? 0.28 + pulsa * 0.3 : 0.3 + pulsa * 0.45);
        if (n.anel) n.anel.rotation.z = -t * 4.2 * mov;
      } else n.halo.material.opacity = claro ? 0.1 + n.sobe * 0.25 : (n.e.estado === 'erro' ? 0.22 : 0) + n.sobe * 0.5;
    });
    arestas.forEach((a) => a.graos.forEach((gr, i) => {
      if (mov) gr.t = (gr.t + dt * a.vel) % 1;
      a.curva.getPoint(gr.t, gr.m.position);
      gr.m.scale.setScalar(0.6 + Math.sin(Math.PI * gr.t) * 0.7);
    }));
    pulsos = pulsos.filter((p) => {
      p.t += dt / 0.75;
      if (p.t >= 1) { conteudo.remove(p.m); p.m.material.dispose(); return false; }
      p.curva.getPoint(p.t, p.m.position);
      p.m.scale.setScalar(2.2 + Math.sin(Math.PI * p.t) * 1.6);
      return true;
    });
    b.renderer.render(scene, cam);

    // rótulos: projeta o LED e as bordas da laje
    const fs = Math.max(10, Math.min(13.5, pxU * 0.235));
    nos.forEach((n) => {
      const z = LD / 2 + 0.04;
      const pl = b.px(n.g.localToWorld(v.set(-LW / 2 + 0.47, 0, z)), cam);
      const pt = b.px(n.g.localToWorld(v.set(-LW / 2 + 0.47 + LED + 0.2, 0, z)), cam);
      const pr = b.px(n.g.localToWorld(v.set(LW / 2 - 0.16, 0, z)), cam);
      const pb = b.px(n.g.localToWorld(v.set(-LW / 2 + 0.47 + LED, 0, z)), cam);
      const dLed = Math.max(8, Math.abs(pb.x - pl.x) * 2);
      n.gl.style.width = n.gl.style.height = dLed + 'px';
      n.gl.style.transform = `translate(${(pl.x - dLed / 2).toFixed(1)}px, ${(pl.y - dLed / 2).toFixed(1)}px)`;
      n.tx.style.fontSize = fs + 'px';
      n.tx.style.maxWidth = Math.max(20, pr.x - pt.x) + 'px';
      n.tx.style.transform = `translate(${pt.x.toFixed(1)}px, ${((pt.y + pr.y) / 2).toFixed(1)}px) translateY(-50%)`;
    });
  };

  function aplicar(lista) {
    const antes = estados;
    estados = new Map(lista.map((e) => [e.id, e.estado]));
    construir(lista);
    // o que mudou: salto no nó; virou "feito" → um pulso corre pelas arestas de saída
    lista.forEach((e) => {
      const era = antes.get(e.id);
      if (era === undefined || era === e.estado) return;
      const n = nos.get(e.id);
      if (n && !b.reduz) n.pop = 1;
      if (e.estado === 'feito' && !b.reduz) arestas.filter((a) => a.de === e.id).forEach((a) => {
        const m = new THREE.Mesh(geoGrao, new THREE.MeshBasicMaterial({ color: b.tema.sucesso }));
        conteudo.add(m);
        pulsos.push({ m, curva: a.curva, t: 0 });
      });
    });
  }
  aplicar(etapas);
  b.iniciar();
  return {
    destruir() {
      b.destruir(); rot.remove(); descartar(scene);
      [geoLaje, geoAro, geoLed, geoAnel, geoHalo, geoGrao, geoPorta].forEach((g) => g.dispose());
      texHalo.dispose();
    },
    atualizar(lista = []) { if (!b.destruido) aplicar(lista); },
    focar(id) { if (b.destruido) return; foco = id ?? null; construir([...nos.values()].map((n) => n.e)); },
  };
}

// ================================================================== 4 · GALÁXIA
// O Claude é o ponto que brilha no centro (fixo). Em volta, por órbita: skills, rotinas, apps (com as notas de cada app
// como luas), artefatos e, no disco de fora, as suas notas em braços (um por pasta). Roda do mouse dá zoom (no ponto sob o
// cursor), arrastar gira e inclina, botão direito (ou Shift) arrasta o plano. Passar o cursor chama aoPassar; clicar, aoClicar.
// Dois temas: no escuro, cores claras somadas (aditivo) sobre o fundo do espaço; no claro, cada ponto tem a sua cor escura e
// saturada (atributo corC) e a mistura é a normal (somar no branco não aparece). uClaro troca entre as duas sem refazer nada.
const GVERT = /* glsl */`
  attribute vec3 cor; attribute vec3 corC; attribute float sz; attribute float al; attribute float idx;
  uniform float uPx, uEsc, uHov, uT, uMov, uMax, uClaro, uGanhoC;
  varying vec3 vC; varying float vA; varying float vH;
  void main() {
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    float h = 1.0 - step(0.5, abs(idx - uHov));
    float tw = 0.86 + 0.14 * sin(uT * 1.6 + idx * 7.31 + position.x * 3.0) * uMov;
    vC = mix(cor, corC, uClaro); vH = h; vA = al * mix(tw, 1.0, h) * mix(1.0, uGanhoC, uClaro);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(sz * uEsc / max(-mv.z, 0.05), 1.2, uMax) * uPx * (1.0 + h * 0.6);
  }`;
const GFRAG = /* glsl */`
  uniform float uNucleo, uClaro;
  varying vec3 vC; varying float vA; varying float vH;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float nucleo = smoothstep(0.17, 0.07, d) * uNucleo;
    float halo = exp(-d * d * mix(30.0, 18.0, uNucleo)) * mix(0.9, 0.55, uNucleo) * smoothstep(0.5, 0.36, d);
    float a = clamp(max(nucleo, halo + vH * 0.25 * halo), 0.0, 1.0) * vA;
    // escuro: o miolo e o ponto sob o cursor clareiam; claro: ficam na cor (o ponto sob o cursor escurece um pouco)
    vec3 c = mix(mix(vC, vec3(1.0), nucleo * 0.5 + vH * 0.2), vC * (1.0 - vH * 0.3), uClaro);
    gl_FragColor = vec4(c, a);
  }`;
// semente estável a partir de um texto (o mesmo id cai sempre no mesmo lugar)
function semente(txt) { let h = 2166136261; for (let i = 0; i < txt.length; i++) { h ^= txt.charCodeAt(i); h = Math.imul(h, 16777619); } return () => { h += 0x6d2b79f5; let t = h; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const gauss = (r) => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };

/** Os anéis (raio no plano) e o período (s por volta) de cada tipo. */
export const GX_ANEIS = { skill: [1.25, 90], rotina: [1.95, 130], app: [2.85, 200], artefato: [3.75, 260], nota: [4.5, 380] };
const GX_FORA = 6.7; // o raio da borda do disco de notas

/**
 * corpos: [{ id, tipo: 'skill'|'rotina'|'app'|'appnota'|'artefato'|'nota', nome, pai? (id do app, para appnota), grupo? (pasta, para nota), rotulo? }]
 * cores: { tipo: '#hex' } (tema escuro) · coresClaro: { tipo: '#hex' } (tema claro; sem ela, as mesmas) · aoPassar(corpo|null, {x, y}) · aoClicar(corpo)
 * API: { destruir(), filtrar(tipo, ligado), zoom(fator), recentrar(), corpos }
 */
export function galaxia(el, { corpos = [], cores = {}, coresClaro = cores, ocultos = [], aoPassar, aoClicar } = {}) {
  const b = base(el);
  if (!b) return NULA;
  b.canvas.style.touchAction = 'pan-y';
  const scene = new THREE.Scene();
  const FOV = 16; // lente fechada: o disco largo enche a faixa sem a borda da frente estourar
  const cam = new THREE.PerspectiveCamera(FOV, 1, 0.05, 900);
  const tanF = Math.tan((FOV / 2) * Math.PI / 180);
  const uni = { uPx: { value: 1 }, uEsc: { value: 300 }, uHov: { value: -1 }, uT: { value: 0 }, uMov: { value: 1 }, uMax: { value: 40 }, uClaro: { value: 0 } };
  const mats = [];
  const mat = (nucleo, extra = {}) => { // extra.uGanhoC: a opacidade no tema claro (multiplica a do ponto)
    const m = new THREE.ShaderMaterial({ uniforms: { ...uni, uNucleo: { value: nucleo }, uGanhoC: { value: 1 }, ...extra }, vertexShader: GVERT, fragmentShader: GFRAG,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    mats.push(m); return m;
  };
  const geo = (n) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('cor', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('corC', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('sz', new THREE.BufferAttribute(new Float32Array(n), 1));
    g.setAttribute('al', new THREE.BufferAttribute(new Float32Array(n), 1));
    g.setAttribute('idx', new THREE.BufferAttribute(new Float32Array(n).fill(-9), 1));
    return g;
  };
  const C = (h) => new THREE.Color(h).convertLinearToSRGB(); // o shader escreve direto no framebuffer: cores como no hex
  const R = semente('lifeos-galaxia');
  const disco = new THREE.Group(); scene.add(disco); // gira devagar (a poeira e os braços)

  // --- poeira: bojo quente, três braços em espiral, campo fraco; e estrelas de fundo
  const quente = C('#ffd2a8'), laranja = C('#ff8a4c'), azul = C('#7ea6ff'), violeta = C('#b49cff'), branco = C('#eef2ff');
  // as mesmas, para o tema claro: escuras e saturadas (aparecem no branco)
  const quenteC = C('#b4380a'), laranjaC = C('#e2580f'), azulC = C('#2459d6'), violetaC = C('#6d3fd6'), brancoC = C('#5a6b8c');
  const NB = 900, NA = 5400, NF = 1500, NE = 700, ND = NB + NA + NF;
  const gD = geo(ND), pD = gD.attributes.position.array, cD = gD.attributes.cor.array, cDC = gD.attributes.corC.array, sD = gD.attributes.sz.array, aD = gD.attributes.al.array;
  for (let i = 0; i < ND; i++) {
    let x, y, z, c, cc, s, a;
    if (i < NB) { // bojo
      const r = Math.abs(gauss(R)) * 0.55, t = R() * Math.PI * 2;
      x = Math.cos(t) * r; z = Math.sin(t) * r; y = gauss(R) * 0.12 * (1 - r);
      c = mix(quente, laranja, Math.min(1, r * 1.4)); cc = mix(quenteC, laranjaC, Math.min(1, r * 1.4)); s = 0.035 + R() * 0.05; a = 0.35 + R() * 0.4;
    } else if (i < NB + NA) { // braços
      const k = i % 3, u = Math.pow(R(), 0.85), r = 0.55 + u * (GX_FORA + 0.4);
      const t = k * (Math.PI * 2 / 3) + Math.log(1 + r) * 2.35 + gauss(R) * (0.16 + 0.05 * r) / Math.max(0.6, r * 0.5);
      const esp = gauss(R) * (0.1 + r * 0.05);
      x = Math.cos(t) * r + esp * Math.cos(t + 1.57); z = Math.sin(t) * r + esp * Math.sin(t + 1.57); y = gauss(R) * (0.09 - u * 0.04);
      c = u < 0.25 ? mix(laranja, azul, u / 0.25) : mix(azul, violeta, Math.min(1, (u - 0.25) / 0.6));
      cc = u < 0.25 ? mix(laranjaC, azulC, u / 0.25) : mix(azulC, violetaC, Math.min(1, (u - 0.25) / 0.6));
      s = 0.022 + R() * 0.045; a = 0.24 + R() * 0.5 * (1 - u * 0.45);
    } else { // campo entre os braços
      const r = 0.8 + Math.sqrt(R()) * (GX_FORA + 0.8), t = R() * Math.PI * 2;
      x = Math.cos(t) * r; z = Math.sin(t) * r; y = gauss(R) * 0.08;
      const q = R() * 0.6;
      c = mix(azul, branco, q); cc = mix(azulC, brancoC, q); s = 0.018 + R() * 0.03; a = 0.1 + R() * 0.22;
    }
    pD.set([x, y, z], i * 3); c.toArray(cD, i * 3); cc.toArray(cDC, i * 3); sD[i] = s; aD[i] = a;
  }
  const poeira = new THREE.Points(gD, mat(0, { uMax: { value: 5 }, uGanhoC: { value: 1 } })); disco.add(poeira);
  const gE = geo(NE), pE = gE.attributes.position.array;
  for (let i = 0; i < NE; i++) {
    const v = new THREE.Vector3(gauss(R), gauss(R), gauss(R)).normalize().multiplyScalar(300 + R() * 200);
    pE.set([v.x, v.y, v.z], i * 3); branco.toArray(gE.attributes.cor.array, i * 3); brancoC.toArray(gE.attributes.corC.array, i * 3); gE.attributes.sz.array[i] = 1.2 + R() * 1.8; gE.attributes.al.array[i] = 0.15 + R() * 0.45;
  }
  const fundo = new THREE.Points(gE, mat(0, { uMax: { value: 3.2 }, uGanhoC: { value: 0.3 } })); scene.add(fundo);

  // --- o Claude: núcleo branco quente e dois halos (respiram de leve; o ponto não muda). Do maior para o menor: na mistura
  // normal (tema claro) quem vem depois fica por cima, e o núcleo tem de ficar por cima dos halos.
  const gC = geo(3);
  [[3.6, '#ff6a2b', '#ffc6a6', 0.32], [1.5, '#ff9a5c', '#f2763a', 0.75], [0.55, '#fff6ec', '#a8360a', 1]].forEach(([s, h, hc, a], i) => {
    C(h).toArray(gC.attributes.cor.array, i * 3); C(hc).toArray(gC.attributes.corC.array, i * 3); gC.attributes.sz.array[i] = s; gC.attributes.al.array[i] = a; });
  const claude = new THREE.Points(gC, mat(0, { uMax: { value: 420 }, uGanhoC: { value: 0.8 } })); scene.add(claude);

  // --- os anéis das órbitas
  const aneis = new THREE.Group(); scene.add(aneis);
  for (const tipo of ['skill', 'rotina', 'app', 'artefato']) {
    const r = GX_ANEIS[tipo][0], pts = [];
    for (let i = 0; i <= 160; i++) { const t = (i / 160) * Math.PI * 2; pts.push(new THREE.Vector3(Math.cos(t) * r, 0, Math.sin(t) * r)); }
    const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: new THREE.Color(cores[tipo] || '#8b949e'), transparent: true, opacity: 0.16, depthWrite: false, blending: THREE.AdditiveBlending })); // o tema acerta em aoTema
    l.userData.tipo = tipo; aneis.add(l);
  }

  // --- os corpos: cada um com órbita (raio, ângulo inicial, velocidade, altura); as luas giram em volta do app
  const lista = corpos.some((c) => c.tipo === 'claude') ? [...corpos] : [{ id: 'claude', tipo: 'claude', nome: 'Claude' }, ...corpos];
  const porId = new Map(lista.map((c) => [c.id, c]));
  const porTipo = (t) => lista.filter((c) => c.tipo === t);
  const giro = (seg) => (Math.PI * 2) / seg;
  for (const tipo of ['skill', 'rotina', 'app', 'artefato']) {
    const cs = porTipo(tipo), [r, per] = GX_ANEIS[tipo];
    cs.forEach((c, i) => { const rr = semente(c.id); c.o = { r: r + (rr() - 0.5) * 0.12, a: (i / cs.length) * Math.PI * 2 + rr() * 0.3, w: giro(per), y: (rr() - 0.5) * 0.06 }; });
  }
  const luas = new Map();
  for (const c of porTipo('appnota')) { if (!luas.has(c.pai)) luas.set(c.pai, []); luas.get(c.pai).push(c); }
  // as luas: uma nuvem em volta do app (mais notas, nuvem mais cheia, mas do mesmo tamanho: não invade a órbita vizinha)
  for (const [, cs] of luas) cs.forEach((c, j) => { const rr = semente(c.id), u = Math.sqrt((j + 0.5) / cs.length); c.o = { r: 0.16 + u * 0.36 + rr() * 0.02, a: j * 2.39996 + rr() * 0.2, w: giro(40 + u * 50), y: (rr() - 0.5) * 0.1, inc: 0.3 + rr() * 0.4 }; });
  const grupos = [...new Set(porTipo('nota').map((c) => c.grupo || ''))];
  grupos.forEach((g, k) => {
    const cs = porTipo('nota').filter((c) => (c.grupo || '') === g), base0 = (k / grupos.length) * Math.PI * 2;
    cs.forEach((c, j) => { const rr = semente(c.id), u = (j + 0.5) / cs.length, r = GX_ANEIS.nota[0] + u * (GX_FORA - GX_ANEIS.nota[0]);
      c.o = { r, a: base0 + u * 1.15 + (rr() - 0.5) * 0.22, w: giro(GX_ANEIS.nota[1]), y: (rr() - 0.5) * 0.14, dr: (rr() - 0.5) * 0.25 }; c.o.r += c.o.dr; });
  });
  const TAM = { claude: 0, skill: 0.11, rotina: 0.11, app: 0.3, appnota: 0.045, artefato: 0.12, nota: 0.07 }; // menores: são milhares de pontos
  const NC = lista.length;
  const gB = geo(NC), pB = gB.attributes.position.array;
  const vis = new Set(['claude', 'skill', 'rotina', 'app', 'appnota', 'artefato', 'nota'].filter((t) => !ocultos.includes(t)));
  lista.forEach((c, i) => {
    c.i = i; c.p = new THREE.Vector3();
    C(cores[c.tipo] || '#ffffff').toArray(gB.attributes.cor.array, i * 3);
    C(coresClaro[c.tipo] || cores[c.tipo] || '#1f2328').toArray(gB.attributes.corC.array, i * 3);
    gB.attributes.sz.array[i] = TAM[c.tipo] ?? 0.1;
    gB.attributes.idx.array[i] = i;
  });
  const marcarVis = () => {
    lista.forEach((c, i) => { gB.attributes.al.array[i] = c.tipo !== 'claude' && vis.has(c.tipo) ? 1 : 0; });
    gB.attributes.al.needsUpdate = true;
    aneis.children.forEach((l) => { l.visible = vis.has(l.userData.tipo); });
  };
  marcarVis();
  const corposPts = new THREE.Points(gB, mat(1, { uMax: { value: 30 } })); scene.add(corposPts);

  let tg = 0; // o tempo das órbitas (para no movimento reduzido)
  function posicionar() {
    for (const c of lista) {
      if (c.tipo === 'claude') continue;
      if (c.tipo === 'appnota') continue;
      const a = c.o.a + tg * c.o.w; c.p.set(Math.cos(a) * c.o.r, c.o.y, Math.sin(a) * c.o.r);
    }
    for (const c of lista) {
      if (c.tipo !== 'appnota') continue;
      const pai = porId.get(c.pai), a = c.o.a + tg * c.o.w;
      const base1 = pai ? pai.p : new THREE.Vector3();
      c.p.set(base1.x + Math.cos(a) * c.o.r, base1.y + c.o.y + Math.sin(a) * c.o.r * c.o.inc * 0.5, base1.z + Math.sin(a) * c.o.r);
    }
    lista.forEach((c, i) => pB.set([c.p.x, c.p.y, c.p.z], i * 3));
    gB.attributes.position.needsUpdate = true;
  }

  // --- rótulos: Claude e apps sempre; o resto quando você se aproxima
  const camada = document.createElement('div'); camada.className = 't3-rotulos gx-rotulos'; el.append(camada);
  // um conjunto fixo de rótulos reaproveitados (com milhares de pontos, um rótulo por ponto pesaria demais)
  const PRI = ['claude', 'app', 'skill', 'rotina', 'artefato', 'nota', 'appnota'];
  const POOL = Array.from({ length: 70 }, () => { const s2 = document.createElement('span'); s2.hidden = true; camada.append(s2); return s2; });
  const LIMIAR = { claude: 9, app: 9, skill: 0.62, rotina: 0.62, artefato: 0.55, appnota: 0.3, nota: 0.34 }; // zoom relativo abaixo do qual o rótulo aparece

  // --- câmera: gira em volta de um alvo no plano; tudo suaviza até o desejado
  const INI = { az: -0.5, el: 0.3, z: 1, alvo: new THREE.Vector3() };
  const atual = { az: INI.az, el: INI.el, z: INI.z, alvo: INI.alvo.clone() };
  const quer = { az: INI.az, el: INI.el, z: INI.z, alvo: INI.alvo.clone() };
  let caber = 10;
  const ZMIN = 0.07, ZMAX = 1.6;
  function medirCaber() {
    // de ponta a ponta: a largura manda; em cima e embaixo a borda do disco pode sair um pouco (como numa foto de galáxia)
    const asp = b.w / b.h, mw = GX_FORA * 0.98, mh = GX_FORA * Math.sin(INI.el) * 0.8;
    caber = Math.max(mw / (tanF * asp), mh / tanF);
  }
  function aplicarCam() {
    medirCaber();
    const d = caber * atual.z;
    cam.position.set(atual.alvo.x + Math.cos(atual.el) * Math.sin(atual.az) * d, atual.alvo.y + Math.sin(atual.el) * d, atual.alvo.z + Math.cos(atual.el) * Math.cos(atual.az) * d);
    cam.lookAt(atual.alvo); cam.updateMatrixWorld();
  }
  b.aoTamanho = () => {
    cam.aspect = b.w / b.h; cam.updateProjectionMatrix();
    uni.uPx.value = b.dpr; uni.uEsc.value = b.h / 2 / tanF;
  };
  // tema: no claro, mistura normal e as cores escuras (o fundo vem do CSS: o canvas é transparente); relido ao trocar o tema
  b.aoTema = () => {
    const claro = b.tema.claro, modo = claro ? THREE.NormalBlending : THREE.AdditiveBlending;
    uni.uClaro.value = claro ? 1 : 0;
    mats.forEach((m) => { m.blending = modo; m.needsUpdate = true; });
    aneis.children.forEach((l) => {
      const tp = l.userData.tipo;
      l.material.color.set((claro ? coresClaro[tp] : cores[tp]) || cores[tp] || '#8b949e');
      l.material.opacity = claro ? 0.3 : 0.16; l.material.blending = modo; l.material.needsUpdate = true;
    });
  };
  b.aoTema();

  // ponto do plano y = 0 sob o cursor (para o zoom ficar onde você aponta)
  const ray = new THREE.Raycaster(), plano = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  function noPlano(ev) { ray.setFromCamera(b.ndc(ev), cam); const v = new THREE.Vector3(); return ray.ray.intersectPlane(plano, v) ? v : null; }
  const limitarAlvo = (v) => { const r = Math.hypot(v.x, v.z), m = GX_FORA * 0.95; if (r > m) v.multiplyScalar(m / r); v.y = 0; return v; };

  // --- quem está sob o cursor (em pixels de tela)
  let cursor = null, sobre = null, arrasto = null, moveu = 0;
  const tmp = new THREE.Vector3();
  function escolher() {
    if (!cursor || arrasto) return null;
    const r = b.canvas.getBoundingClientRect(), x = cursor.x - r.left, y = cursor.y - r.top;
    let melhor = null, md = Infinity;
    for (const c of lista) {
      if (c.tipo !== 'claude' && !vis.has(c.tipo)) continue;
      tmp.copy(c.p).project(cam); if (tmp.z > 1) continue;
      const sx = (tmp.x + 1) / 2 * b.w, sy = (1 - tmp.y) / 2 * b.h;
      const prof = Math.max(0.05, -tmp.copy(c.p).applyMatrix4(cam.matrixWorldInverse).z);
      const px = c.tipo === 'claude' ? 16 : c.tipo === 'app' ? 14 : Math.max(8, Math.min(30, (TAM[c.tipo] * uni.uEsc.value) / prof) * 0.5 + 3);
      const d = Math.hypot(sx - x, sy - y), peso = c.tipo === 'app' || c.tipo === 'claude' ? d - 10 : d; // o planeta ganha das luas em volta dele
      if (d < px && peso < md) { md = peso; melhor = c; melhor._x = sx; melhor._y = sy; }
    }
    return melhor;
  }
  const ouvir = b.ouvir;
  ouvir(b.canvas, 'pointermove', (ev) => {
    cursor = { x: ev.clientX, y: ev.clientY };
    if (!arrasto) return;
    const dx = ev.clientX - arrasto.x, dy = ev.clientY - arrasto.y; moveu += Math.abs(dx) + Math.abs(dy);
    arrasto.x = ev.clientX; arrasto.y = ev.clientY;
    if (arrasto.pan) {
      const s = (caber * atual.z * tanF * 2) / b.h;
      const dir = new THREE.Vector3(); cam.getWorldDirection(dir); dir.y = 0; dir.normalize();
      const lado = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
      quer.alvo.addScaledVector(lado, -dx * s).addScaledVector(dir, dy * s / Math.max(0.35, Math.sin(atual.el)));
      limitarAlvo(quer.alvo); atual.alvo.copy(quer.alvo);
    } else {
      quer.az -= dx * 0.0065; atual.az = quer.az;
      quer.el = Math.max(0.12, Math.min(1.38, quer.el + dy * 0.0045)); atual.el = quer.el;
    }
  });
  ouvir(b.canvas, 'pointerdown', (ev) => {
    if (ev.pointerType === 'mouse' && ev.button > 2) return;
    arrasto = { x: ev.clientX, y: ev.clientY, pan: ev.button === 2 || ev.button === 1 || ev.shiftKey, id: ev.pointerId }; moveu = 0;
    b.canvas.setPointerCapture?.(ev.pointerId); b.canvas.classList.add('gx-arrastando');
  });
  const soltar = (ev) => {
    if (!arrasto) return;
    const clique = moveu < 5 && !arrasto.pan;
    b.canvas.releasePointerCapture?.(arrasto.id); arrasto = null; b.canvas.classList.remove('gx-arrastando');
    if (clique && ev.type === 'pointerup') { cursor = { x: ev.clientX, y: ev.clientY }; const c = escolher(); if (c) aoClicar?.(c); }
  };
  ouvir(b.canvas, 'pointerup', soltar);
  ouvir(b.canvas, 'pointercancel', soltar);
  ouvir(b.canvas, 'pointerleave', () => { if (!arrasto) { cursor = null; } });
  ouvir(b.canvas, 'contextmenu', (ev) => ev.preventDefault());
  // a roda só dá zoom depois de um clique dentro da galáxia; antes disso (ou depois de clicar fora) ela rola a página
  let ativo = false, avisoT = 0;
  const aviso = document.createElement('div'); aviso.className = 'gx-aviso'; aviso.textContent = 'Clique aqui dentro para usar o zoom'; aviso.hidden = true; el.append(aviso);
  const ativar = (sim) => { ativo = sim; el.classList.toggle('gx-ativo', sim); if (sim) aviso.hidden = true; };
  const zona = el.closest('.gx') || el; // a legenda e os botões do widget contam como dentro
  ouvir(document, 'pointerdown', (ev) => ativar(zona.contains(ev.target)), true);
  ouvir(b.canvas, 'wheel', (ev) => {
    if (!ativo) { aviso.hidden = false; clearTimeout(avisoT); avisoT = setTimeout(() => { aviso.hidden = true; }, 1400); return; }
    const f = Math.exp((ev.deltaMode === 1 ? ev.deltaY * 16 : ev.deltaY) * (ev.ctrlKey ? 0.01 : 0.0016));
    if (f > 1 && quer.z >= ZMAX - 1e-3) return; // já está todo afastado: deixa a página rolar
    if (f < 1 && quer.z <= ZMIN + 1e-3) { ev.preventDefault(); return; }
    ev.preventDefault();
    const antes = noPlano(ev);
    atual.z = quer.z = Math.max(ZMIN, Math.min(ZMAX, quer.z * f));
    aplicarCam();
    const depois = noPlano(ev);
    if (antes && depois) { quer.alvo.add(antes.sub(depois)); limitarAlvo(quer.alvo); atual.alvo.copy(quer.alvo); }
  }, { passive: false });

  // --- o laço
  let hovAnt = null, quadroN = 0, ultCursor = null;
  b.aoQuadro = (dt, t) => {
    uni.uMov.value = b.reduz ? 0 : 1;
    if (!b.reduz) { tg += dt; disco.rotation.y = -tg * giro(GX_ANEIS.nota[1]); }
    uni.uT.value = t;
    const k = b.reduz ? 1 : Math.min(1, dt * 7);
    atual.az += (quer.az - atual.az) * k; atual.el += (quer.el - atual.el) * k; atual.z += (quer.z - atual.z) * k; atual.alvo.lerp(quer.alvo, k);
    aplicarCam();
    posicionar();
    // o Claude respira (só o halo)
    const resp = b.reduz ? 1 : 1 + Math.sin(t * 1.4) * 0.06;
    gC.attributes.sz.array[1] = 1.5 * resp; gC.attributes.sz.array[0] = 3.6 * (2 - resp); gC.attributes.sz.needsUpdate = true;
    if (cursor !== ultCursor || quadroN % 4 === 0) { sobre = escolher(); ultCursor = cursor; }
    uni.uHov.value = sobre && sobre.tipo !== 'claude' ? sobre.i : -1;
    b.canvas.style.cursor = arrasto ? 'grabbing' : sobre ? 'pointer' : 'grab';
    if (sobre !== hovAnt || sobre) { aoPassar?.(sobre, sobre ? { x: sobre._x, y: sobre._y } : null); hovAnt = sobre; }
    // rótulos: a cada 3 quadros; por prioridade (Claude, apps, skills e rotinas, artefatos, notas) e, no mesmo tipo, os mais perto do centro da tela
    if (++quadroN % 3 === 0 || arrasto) {
      const cand = [];
      for (const c of lista) {
        if ((c.tipo !== 'claude' && !vis.has(c.tipo)) || atual.z >= LIMIAR[c.tipo] || c === sobre) continue;
        tmp.copy(c.p).project(cam); if (tmp.z > 1 || tmp.x < -1.05 || tmp.x > 1.05 || tmp.y < -1.05 || tmp.y > 1.05) continue;
        cand.push([PRI.indexOf(c.tipo) * 4 + Math.hypot(tmp.x, tmp.y), c, (tmp.x + 1) / 2 * b.w, (1 - tmp.y) / 2 * b.h]);
      }
      cand.sort((x, y) => x[0] - y[0]);
      const postos = []; let k = 0;
      for (const [, c, sx, sy0] of cand) {
        if (k >= POOL.length) break;
        const sy = sy0 + (c.tipo === 'claude' ? 20 : c.tipo === 'app' ? 12 : 8);
        if (sx < 30 || sx > b.w - 30 || sy < 14 || sy > b.h - 8) continue;
        const lw = c.nome.length * 6.2 + 6, r = { x0: sx - lw / 2, x1: sx + lw / 2, y0: sy - 2, y1: sy + 13 };
        if (postos.some((q2) => r.x0 < q2.x1 && q2.x0 < r.x1 && r.y0 < q2.y1 && q2.y0 < r.y1)) continue;
        postos.push(r);
        const s2 = POOL[k++]; if (s2.textContent !== c.nome) s2.textContent = c.nome; s2.className = 'gx-rot gx-rot-' + c.tipo; s2.dataset.id = c.id; s2.hidden = false;
        s2.style.transform = `translate(${sx.toFixed(1)}px, ${sy.toFixed(1)}px) translateX(-50%)`;
      }
      for (; k < POOL.length; k++) if (!POOL[k].hidden) POOL[k].hidden = true;
    }
    renderer.render(scene, cam);
  };
  const renderer = b.renderer;
  b.iniciar();
  b.aoTamanho();

  return {
    corpos: lista,
    filtrar(tipo, ligado) { if (ligado) vis.add(tipo); else vis.delete(tipo); marcarVis(); },
    zoom(f) { quer.z = Math.max(ZMIN, Math.min(ZMAX, quer.z * f)); },
    tela(id) { const c = porId.get(id); if (!c) return null; tmp.copy(c.p).project(cam); return { x: (tmp.x + 1) / 2 * b.w, y: (1 - tmp.y) / 2 * b.h }; }, // onde o ponto está, em px do widget
    recentrar() { quer.az = INI.az; quer.el = INI.el; quer.z = INI.z; quer.alvo.copy(INI.alvo); },
    destruir() { if (b.destruido) return; clearTimeout(avisoT); b.destruir(); camada.remove(); aviso.remove(); descartar(scene); mats.forEach((m) => m.dispose()); },
  };
}
