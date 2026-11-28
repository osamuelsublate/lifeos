// LifeOS v2 — cena 3D do app Treino: os anéis de recuperação (três arcos concêntricos com volume, que você gira).
// No molde do tres.js: um canvas que preenche `el`, cores lidas das variáveis CSS do tema, { destruir, atualizar }.
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

const NULA = { destruir() {}, atualizar() {} };
const RESERVA = { bg: '#0d1117', 'bg-sutil': '#151b23', borda: '#3d444d', fg: '#f0f6fc', marca: '#ff6a2b', link: '#4493f8', sucesso: '#3fb950', atencao: '#d29922', perigo: '#f85149', feito: '#ab7df8', neutro: '#656c76' };

function lerTema(el) {
  const sonda = document.createElement('span');
  sonda.style.cssText = 'position:absolute;width:0;height:0;visibility:hidden;pointer-events:none';
  el.append(sonda);
  const t = {};
  for (const [k, reserva] of Object.entries(RESERVA)) {
    sonda.style.color = `var(--${k}, ${reserva})`;
    const m = /rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)/.exec(getComputedStyle(sonda).color);
    t[k] = m ? new THREE.Color().setRGB(+m[1] / 255, +m[2] / 255, +m[3] / 255, THREE.SRGBColorSpace) : new THREE.Color(reserva);
  }
  sonda.remove();
  t.claro = t.bg.r * 0.3 + t.bg.g * 0.59 + t.bg.b * 0.11 > 0.35;
  return t;
}
// mistura em sRGB (o que o olho espera)
const mixS = (a, b, k) => a.clone().convertLinearToSRGB().lerp(b.clone().convertLinearToSRGB(), k).convertSRGBToLinear();

/**
 * Anéis de recuperação. aneis: [{ id, valor 0..1, cor: 'marca' | 'link' | 'sucesso' | … }] de fora para dentro.
 * aoPassar(id | null) ao passar o ponteiro num anel. API: { destruir(), atualizar(aneis) }
 */
export function aneis(el, { aneis: dados = [], aoPassar } = {}) {
  if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:pan-y;outline:none;cursor:grab';
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true }); } catch { el.classList.add('sem-3d'); return NULA; }
  renderer.setClearColor(0x000000, 0);
  el.append(canvas);

  const scene = new THREE.Scene();
  const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
  const amb = new THREE.AmbientLight(0xffffff, 1.5);
  const sol = new THREE.DirectionalLight(0xffffff, 2.2); sol.position.set(-3, 5, 6);
  const contra = new THREE.DirectionalLight(0xffffff, 0.7); contra.position.set(4, -2, -5);
  scene.add(amb, sol, contra);
  const pivo = new THREE.Group();
  scene.add(pivo);

  const TUBO = 0.105, PASSO = 0.3, R0 = 1.12;
  let tema = lerTema(el), itens = [], nasc = -1, destruido = false, visivel = null, raf = 0, sobre = null; // visivel: null = ainda não sei
  const reduz = matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.movimento === 'parado'; // respeita também o campo Movimento das Configurações
  const matTrilho = new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, transparent: true, opacity: 0.9 });

  function arco(item, frac) {
    const a = Math.max(0.02, Math.min(0.999, frac)) * Math.PI * 2;
    item.arco.geometry.dispose();
    item.arco.geometry = new THREE.TorusGeometry(item.r, TUBO, 20, Math.max(8, Math.round(120 * frac)), a);
    item.arco.rotation.z = Math.PI / 2 - a; // começa no alto e anda no sentido horário
    item.ini.position.set(0, item.r, 0);
    item.fim.position.set(Math.cos(Math.PI / 2 - a) * item.r, Math.sin(Math.PI / 2 - a) * item.r, 0);
  }
  function montar() {
    for (const it of itens) { pivo.remove(it.grupo); it.grupo.traverse((o) => o.geometry?.dispose()); it.mat.dispose(); }
    itens = dados.map((d, k) => {
      const r = R0 - k * PASSO;
      const grupo = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.15 });
      const trilho = new THREE.Mesh(new THREE.TorusGeometry(r, TUBO * 0.82, 14, 120), matTrilho);
      const arcoM = new THREE.Mesh(new THREE.BufferGeometry(), mat);
      const ponta = new THREE.SphereGeometry(TUBO, 20, 14);
      const ini = new THREE.Mesh(ponta, mat), fim = new THREE.Mesh(ponta, mat);
      grupo.add(trilho, arcoM, ini, fim);
      grupo.position.z = k * 0.05; // um degrau: os de dentro vêm um pouco à frente
      [trilho, arcoM, ini, fim].forEach((m) => { m.userData.id = d.id; });
      pivo.add(grupo);
      return { id: d.id, r, grupo, mat, arco: arcoM, ini, fim, valor: d.valor, cor: d.cor, atual: -1 };
    });
    colorir();
  }
  function colorir() {
    matTrilho.color.copy(mixS(tema.bg, tema.neutro, tema.claro ? 0.22 : 0.42));
    for (const it of itens) {
      const c = tema[it.cor] || tema.marca;
      it.mat.color.copy(c);
      it.mat.emissive.copy(c).multiplyScalar(tema.claro ? 0.06 : 0.22 + (sobre === it.id ? 0.25 : 0));
    }
    amb.intensity = tema.claro ? 2.3 : 1.4;
    sol.intensity = tema.claro ? 1.6 : 2.4;
  }

  let w = 1, h = 1;
  function medir() {
    w = Math.max(1, el.clientWidth); h = Math.max(1, el.clientHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    cam.aspect = w / h;
    const raio = R0 + TUBO + 0.06; // enquadra o anel de fora no menor lado
    const dist = raio / Math.tan((cam.fov * Math.PI / 180) / 2) / Math.min(1, cam.aspect);
    cam.position.set(0, 0, dist);
    cam.updateProjectionMatrix();
  }

  // arrastar para girar; solta e volta devagar
  let rotX = -0.5, rotY = 0.45, alvoX = -0.5, alvoY = 0.45, arrasto = null, parado = 0;
  const ray = new THREE.Raycaster();
  const ndc = (ev) => { const r = canvas.getBoundingClientRect(); return new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -(((ev.clientY - r.top) / r.height) * 2 - 1)); };
  const baixo = (ev) => { arrasto = { x: ev.clientX, y: ev.clientY, rx: alvoX, ry: alvoY }; canvas.setPointerCapture?.(ev.pointerId); canvas.style.cursor = 'grabbing'; };
  const move = (ev) => {
    if (arrasto) {
      alvoY = arrasto.ry + (ev.clientX - arrasto.x) * 0.012;
      alvoX = Math.max(-1.2, Math.min(0.5, arrasto.rx + (ev.clientY - arrasto.y) * 0.008));
      parado = 0;
      return;
    }
    ray.setFromCamera(ndc(ev), cam);
    const hit = ray.intersectObjects(pivo.children, true)[0];
    const id = hit?.object.userData.id ?? null;
    if (id !== sobre) { sobre = id; colorir(); aoPassar?.(sobre); }
  };
  const solta = () => { arrasto = null; canvas.style.cursor = 'grab'; };
  const sai = () => { if (sobre !== null) { sobre = null; colorir(); aoPassar?.(null); } };
  canvas.addEventListener('pointerdown', baixo); canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerup', solta); canvas.addEventListener('pointercancel', solta); canvas.addEventListener('pointerleave', sai);

  const facil = (x) => 1 - Math.pow(1 - x, 3);
  function quadro(agora) {
    if (destruido || visivel === false) { raf = 0; return; }
    const t = agora / 1000;
    // antes de saber se está na tela, desenha cheio (uma captura da página inteira não fica com os anéis vazios);
    // a entrada animada começa quando a cena aparece de fato
    const k = reduz || nasc < 0 ? 1 : Math.min(1, (agora - nasc) / 1400);
    for (const [n, it] of itens.entries()) {
      const kk = reduz ? 1 : facil(Math.max(0, Math.min(1, (k * 1.3) - n * 0.15)));
      const frac = it.valor * kk;
      if (Math.abs(frac - it.atual) > 0.002) { arco(it, frac); it.atual = frac; }
      it.grupo.scale.setScalar(1 + (sobre === it.id ? 0.03 : 0));
    }
    if (!arrasto && !reduz) { parado += 1 / 60; if (parado > 2) { alvoX += (-0.5 - alvoX) * 0.02; alvoY += (0.45 + Math.sin(t * 0.45) * 0.35 - alvoY) * 0.02; } }
    rotX += (alvoX - rotX) * 0.12; rotY += (alvoY - rotY) * 0.12;
    pivo.rotation.set(rotX, rotY, 0);
    renderer.render(scene, cam);
    raf = requestAnimationFrame(quadro);
  }
  const ligar = () => { if (!raf && !destruido) raf = requestAnimationFrame(quadro); };

  const ro = new ResizeObserver(() => { medir(); ligar(); }); ro.observe(el);
  const io = new IntersectionObserver((es) => {
    const v = es[es.length - 1].isIntersecting;
    if (v && visivel !== true && nasc < 0) nasc = performance.now();
    visivel = v;
    if (v) ligar();
  });
  io.observe(el);
  const mo = new MutationObserver(() => { if (destruido) return; tema = lerTema(el); colorir(); });
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-tema', 'class', 'style'] });

  medir(); montar(); ligar();
  return {
    destruir() {
      if (destruido) return;
      destruido = true;
      cancelAnimationFrame(raf);
      ro.disconnect(); io.disconnect(); mo.disconnect();
      scene.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
      matTrilho.dispose();
      renderer.dispose(); renderer.forceContextLoss?.();
      canvas.remove();
    },
    atualizar(novos) {
      if (destruido) return;
      if (novos.length !== itens.length) { dados = novos; montar(); return; }
      novos.forEach((d, k) => { itens[k].valor = d.valor; itens[k].cor = d.cor; });
      colorir();
    },
  };
}
