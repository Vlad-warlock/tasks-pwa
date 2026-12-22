// Глобальний живий 3D-фон неба Ковчега (нуль CDN, автоматичний Eco-тротлінг)
const STORAGE_BG3D_MODE = 'tasks_pwa_bg3d_mode';
const VALID_BG3D_MODES = ['live', 'dim', 'off'];

const THEME_PALETTES = {
  obsidian: {
    top: '#060a12', mid: '#0b1222', bot: '#101a2e',
    nebulaA: 'rgba(56, 217, 192, 0.08)', nebulaB: 'rgba(216, 175, 96, 0.09)',
    horizon: 'rgba(216, 175, 96, 0.10)', star: '#e2e8f0',
    emberA: '#e2b866', emberB: '#38d9c0'
  },
  brass: {
    top: '#0d0907', mid: '#17100b', bot: '#21160f',
    nebulaA: 'rgba(218, 178, 108, 0.09)', nebulaB: 'rgba(180, 96, 42, 0.08)',
    horizon: 'rgba(226, 184, 102, 0.12)', star: '#f5e6c8',
    emberA: '#f59e0b', emberB: '#e2b866'
  },
  parchment: {
    top: '#140e09', mid: '#22170f', bot: '#2e1f14',
    nebulaA: 'rgba(232, 194, 118, 0.10)', nebulaB: 'rgba(155, 116, 62, 0.09)',
    horizon: 'rgba(240, 206, 134, 0.13)', star: '#fae6be',
    emberA: '#f3d285', emberB: '#d89b48'
  },
  oled: {
    top: '#020406', mid: '#040a0e', bot: '#071217',
    nebulaA: 'rgba(0, 229, 160, 0.07)', nebulaB: 'rgba(56, 189, 248, 0.07)',
    horizon: 'rgba(0, 229, 160, 0.10)', star: '#d1fae5',
    emberA: '#00e5a0', emberB: '#38bdf8'
  }
};

const scene = {
  canvas: null,
  ctx: null,
  rafId: 0,
  width: 0,
  height: 0,
  dpr: 1,
  mode: 'live',
  themeMode: 'obsidian',
  activeView: 'kovcheg',
  hasStorm: false,
  lastFrameAt: 0,
  pointerX: 0,
  pointerY: 0,
  targetX: 0,
  targetY: 0,
  stars: [],
  clouds: [],
  embers: [],
  stormFlash: 0,
  nextFlashAt: 0
};

function buildEntities() {
  scene.stars = Array.from({ length: 56 }, () => ({
    x: Math.random(),
    y: Math.random() * 0.78,
    r: 0.6 + Math.random() * 1.4,
    phase: Math.random() * Math.PI * 2,
    speed: 0.5 + Math.random() * 1.3,
    depth: 0.25 + Math.random() * 0.75
  }));

  scene.clouds = Array.from({ length: 8 }, (_, idx) => ({
    x: (idx / 8) + Math.random() * 0.12,
    y: 0.18 + (idx % 4) * 0.19 + Math.random() * 0.06,
    rx: 0.22 + Math.random() * 0.18,
    ry: 0.09 + Math.random() * 0.07,
    vx: (0.002 + Math.random() * 0.004) * (idx % 2 === 0 ? 1 : -0.7),
    depth: 0.35 + (idx % 3) * 0.3,
    alt: idx % 2 === 0
  }));

  scene.embers = Array.from({ length: 28 }, (_, idx) => ({
    x: Math.random(),
    y: Math.random(),
    vy: 0.012 + Math.random() * 0.022,
    swayAmp: 0.008 + Math.random() * 0.014,
    swayFreq: 0.6 + Math.random() * 1.1,
    phase: Math.random() * Math.PI * 2,
    r: 1.0 + Math.random() * 1.8,
    depth: 0.4 + Math.random() * 0.8,
    alt: idx % 3 === 0
  }));
}

function resizeCanvas() {
  if (!scene.canvas) return;
  scene.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  scene.width = Math.max(320, window.innerWidth || 1280);
  scene.height = Math.max(320, window.innerHeight || 720);
  scene.canvas.width = Math.floor(scene.width * scene.dpr);
  scene.canvas.height = Math.floor(scene.height * scene.dpr);
  if (scene.ctx) scene.ctx.setTransform(scene.dpr, 0, 0, scene.dpr, 0, 0);
}

function drawFrame(now, dtSec) {
  const ctx = scene.ctx;
  const w = scene.width;
  const h = scene.height;
  if (!ctx || !w || !h) return;

  const pal = THEME_PALETTES[scene.themeMode] || THEME_PALETTES.obsidian;
  const isHub = scene.activeView === 'kovcheg';
  const intensity = scene.mode === 'dim' ? 0.55 : isHub ? 1 : 0.72;

  scene.pointerX += (scene.targetX - scene.pointerX) * 0.06;
  scene.pointerY += (scene.targetY - scene.pointerY) * 0.06;

  // Sky gradient
  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, pal.top);
  grad.addColorStop(0.56, pal.mid);
  grad.addColorStop(1, pal.bot);
  ctx.globalAlpha = 1;
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Horizon atmospheric glow
  const horiz = ctx.createRadialGradient(
    w * (0.5 + scene.pointerX * 0.04), h * 0.92, 20,
    w * 0.5, h * 0.88, Math.max(w, h) * 0.68
  );
  horiz.addColorStop(0, pal.horizon);
  horiz.addColorStop(1, 'transparent');
  ctx.globalAlpha = intensity;
  ctx.fillStyle = horiz;
  ctx.fillRect(0, 0, w, h);

  // Drifting volumetric clouds
  for (const c of scene.clouds) {
    c.x += c.vx * dtSec;
    if (c.x > 1.28) c.x = -0.28;
    if (c.x < -0.28) c.x = 1.28;
    const cx = c.x * w + scene.pointerX * 26 * c.depth;
    const cy = c.y * h + scene.pointerY * 14 * c.depth;
    const rad = Math.max(w * c.rx, h * c.ry);
    const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rad);
    cg.addColorStop(0, c.alt ? pal.nebulaA : pal.nebulaB);
    cg.addColorStop(1, 'transparent');
    ctx.globalAlpha = intensity;
    ctx.fillStyle = cg;
    ctx.beginPath();
    ctx.ellipse(cx, cy, w * c.rx, h * c.ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Twinkling stars
  ctx.fillStyle = pal.star;
  const t = now * 0.001;
  for (const s of scene.stars) {
    const sx = ((s.x * w + scene.pointerX * 14 * s.depth) + w) % w;
    const sy = s.y * h + scene.pointerY * 10 * s.depth;
    const alpha = (0.22 + 0.55 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase))) * intensity;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Rising embers / sky fireflies
  for (const e of scene.embers) {
    e.y -= e.vy * dtSec;
    if (e.y < -0.04) {
      e.y = 1.04;
      e.x = Math.random();
    }
    const ex = (e.x + Math.sin(t * e.swayFreq + e.phase) * e.swayAmp) * w + scene.pointerX * 22 * e.depth;
    const ey = e.y * h + scene.pointerY * 16 * e.depth;
    ctx.globalAlpha = 0.42 * intensity * (0.4 + 0.6 * Math.sin(t * 1.4 + e.phase));
    ctx.fillStyle = e.alt ? pal.emberB : pal.emberA;
    ctx.beginPath();
    ctx.arc(ex, ey, e.r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle distant storm sheet-lightning when storm raids exist
  if (scene.hasStorm && scene.mode === 'live') {
    if (now >= scene.nextFlashAt) {
      scene.stormFlash = 0.14;
      scene.nextFlashAt = now + 4800 + Math.random() * 6200;
    }
    if (scene.stormFlash > 0.004) {
      ctx.globalAlpha = scene.stormFlash;
      ctx.fillStyle = '#fca5a5';
      ctx.fillRect(0, 0, w, h * 0.6);
      scene.stormFlash *= 0.88;
    }
  }
  ctx.globalAlpha = 1;
}

function tick(now) {
  scene.rafId = 0;
  if (scene.mode === 'off' || document.hidden) return;
  const minInterval = (scene.mode === 'dim' || scene.activeView !== 'kovcheg') ? 45 : 16;
  const elapsed = now - (scene.lastFrameAt || now);
  if (elapsed >= minInterval) {
    const dtSec = Math.min(0.1, Math.max(0.016, elapsed / 1000));
    scene.lastFrameAt = now;
    drawFrame(now, dtSec);
  }
  scene.rafId = requestAnimationFrame(tick);
}

function ensureLoop() {
  if (scene.mode === 'off' || document.hidden) {
    if (scene.rafId) {
      cancelAnimationFrame(scene.rafId);
      scene.rafId = 0;
    }
    return;
  }
  if (!scene.rafId) {
    scene.lastFrameAt = performance.now();
    drawFrame(scene.lastFrameAt, 0.016);
    scene.rafId = requestAnimationFrame(tick);
  }
}

export function getArkSceneMode() {
  return scene.mode;
}

export function setArkSceneMode(mode) {
  const clean = VALID_BG3D_MODES.includes(mode) ? mode : 'live';
  scene.mode = clean;
  document.body.dataset.bg3dMode = clean;
  try { localStorage.setItem(STORAGE_BG3D_MODE, clean); } catch (_) {}
  ensureLoop();
  return clean;
}

export function syncArkSceneState({ activeView, themeMode, hasStorm } = {}) {
  let dirty = false;
  if (activeView && activeView !== scene.activeView) {
    scene.activeView = activeView;
    dirty = true;
  }
  if (themeMode && themeMode !== scene.themeMode) {
    scene.themeMode = THEME_PALETTES[themeMode] ? themeMode : 'obsidian';
    dirty = true;
  }
  if (typeof hasStorm === 'boolean' && hasStorm !== scene.hasStorm) {
    scene.hasStorm = hasStorm;
    dirty = true;
  }
  if (dirty && scene.mode !== 'off') drawFrame(performance.now(), 0.016);
}

export function initArkScene() {
  let canvas = document.getElementById('arkWorldCanvas');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'arkWorldCanvas';
    canvas.className = 'ark-world-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    document.body.prepend(canvas);
  }
  scene.canvas = canvas;
  scene.ctx = canvas.getContext('2d', { alpha: false });
  buildEntities();
  resizeCanvas();

  let saved = '';
  try { saved = localStorage.getItem(STORAGE_BG3D_MODE) || ''; } catch (_) {}
  if (!VALID_BG3D_MODES.includes(saved)) {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    saved = reduce ? 'dim' : 'live';
  }
  scene.mode = saved;
  document.body.dataset.bg3dMode = saved;

  window.addEventListener('resize', resizeCanvas);
  document.addEventListener('visibilitychange', ensureLoop);

  if (window.matchMedia?.('(pointer: fine)').matches) {
    window.addEventListener('pointermove', (e) => {
      scene.targetX = (e.clientX / (scene.width || 1) - 0.5) * 2;
      scene.targetY = (e.clientY / (scene.height || 1) - 0.5) * 2;
    }, { passive: true });
  }

  ensureLoop();
}
