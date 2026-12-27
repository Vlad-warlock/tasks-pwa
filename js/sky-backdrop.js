// Космічний фон, багатошарові органічні туманності з процедурним шумом, 3-шаровий паралакс і горизонт Skyrim
import { rgbaColor } from './constellation-map.js';

const TWO_PI = Math.PI * 2;
let noiseTile = null;
let dustSprite = null;

function makeRng(seed) {
  let s = (Math.abs(Math.floor(seed)) % 2147483646) || 1;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}

function getNoiseTile() {
  if (noiseTile) return noiseTile;
  const cv = document.createElement('canvas');
  cv.width = 128; cv.height = 128;
  const g = cv.getContext('2d');
  const img = g.createImageData(128, 128);
  const d = img.data;
  const rnd = makeRng(4271);
  // Smooth coarse value noise grid (16x16) upsampled bilinearly for organic cloud grain
  const grid = new Float32Array(16 * 16);
  for (let i = 0; i < grid.length; i++) grid[i] = rnd();
  const sample = (fx, fy) => {
    const x0 = Math.floor(fx) & 15, y0 = Math.floor(fy) & 15;
    const x1 = (x0 + 1) & 15, y1 = (y0 + 1) & 15;
    const tx = fx - Math.floor(fx), ty = fy - Math.floor(fy);
    const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
    const a = grid[y0 * 16 + x0] * (1 - sx) + grid[y0 * 16 + x1] * sx;
    const b = grid[y1 * 16 + x0] * (1 - sx) + grid[y1 * 16 + x1] * sx;
    return a * (1 - sy) + b * sy;
  };
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const n1 = sample(x / 16, y / 16);
      const n2 = sample(x / 8 + 3.7, y / 8 + 1.9);
      const n3 = rnd();
      const v = n1 * 0.58 + n2 * 0.28 + n3 * 0.14;
      const idx = (y * 128 + x) * 4;
      d[idx] = 255; d[idx + 1] = 255; d[idx + 2] = 255;
      d[idx + 3] = Math.round(Math.max(0, Math.min(255, (1 - v) * 145)));
    }
  }
  g.putImageData(img, 0, 0);
  noiseTile = cv;
  return cv;
}

function getDustSprite() {
  if (dustSprite) return dustSprite;
  const cv = document.createElement('canvas');
  cv.width = 32; cv.height = 32;
  const g = cv.getContext('2d');
  const gr = g.createRadialGradient(16, 16, 0, 16, 16, 15);
  gr.addColorStop(0, 'rgba(226, 240, 255, 0.85)');
  gr.addColorStop(0.35, 'rgba(186, 230, 253, 0.28)');
  gr.addColorStop(1, 'rgba(186, 230, 253, 0)');
  g.fillStyle = gr;
  g.beginPath(); g.arc(16, 16, 15, 0, TWO_PI); g.fill();
  dustSprite = cv;
  return cv;
}

export function createOrganicNebulaSprite(c1, c2) {
  const size = 320;
  const half = size / 2;
  const cv = document.createElement('canvas');
  cv.width = size; cv.height = size;
  const g = cv.getContext('2d');
  const rnd = makeRng(c1.charCodeAt(1) * 193 + c2.charCodeAt(2) * 71 + c1.charCodeAt(4) * 31);

  // 3 offset elliptical cloud lobes around the periphery (no bright central hotspot)
  g.save();
  g.globalCompositeOperation = 'lighter';
  const lobes = [
    { ang: rnd() * TWO_PI, dist: 52, rx: 108, ry: 72, col: c1, op: 0.28 },
    { ang: 2.15 + rnd() * 0.7, dist: 58, rx: 98, ry: 64, col: c2, op: 0.23 },
    { ang: 4.25 + rnd() * 0.7, dist: 48, rx: 88, ry: 58, col: c1, op: 0.19 }
  ];
  for (const l of lobes) {
    const lx = half + Math.cos(l.ang) * l.dist;
    const ly = half + Math.sin(l.ang) * l.dist;
    g.save();
    g.translate(lx, ly);
    g.rotate(l.ang + 0.55);
    g.scale(l.rx / 100, l.ry / 100);
    const gr = g.createRadialGradient(0, 0, 4, 0, 0, 100);
    gr.addColorStop(0, rgbaColor(l.col, l.op));
    gr.addColorStop(0.5, rgbaColor(l.col, l.op * 0.42));
    gr.addColorStop(1, rgbaColor(l.col, 0));
    g.fillStyle = gr;
    g.beginPath(); g.arc(0, 0, 100, 0, TWO_PI); g.fill();
    g.restore();
  }

  // Secondary organic wisps along the outer ring
  for (let i = 0; i < 9; i++) {
    const ang = (i / 9) * TWO_PI + rnd() * 0.45;
    const dist = 42 + rnd() * 58;
    const r = 34 + rnd() * 44;
    const col = i % 2 ? c2 : c1;
    const op = 0.08 + rnd() * 0.09;
    const x = half + Math.cos(ang) * dist;
    const y = half + Math.sin(ang) * dist;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, rgbaColor(col, op));
    gr.addColorStop(0.55, rgbaColor(col, op * 0.35));
    gr.addColorStop(1, rgbaColor(col, 0));
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, r, 0, TWO_PI); g.fill();
  }
  g.restore();

  // Carve procedural noise texture into clouds so they look wispy, not flat gradients
  const tile = getNoiseTile();
  g.save();
  g.globalCompositeOperation = 'destination-out';
  g.globalAlpha = 0.36;
  const pat = g.createPattern(tile, 'repeat');
  if (pat) { g.fillStyle = pat; g.fillRect(0, 0, size, size); }

  // Keep constellation center darker & higher-contrast so stars and energy edges pop cleanly
  g.globalAlpha = 1;
  const hollow = g.createRadialGradient(half, half, 0, half, half, 78);
  hollow.addColorStop(0, 'rgba(0,0,0,0.52)');
  hollow.addColorStop(0.55, 'rgba(0,0,0,0.22)');
  hollow.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = hollow;
  g.beginPath(); g.arc(half, half, 78, 0, TWO_PI); g.fill();
  g.restore();

  return cv;
}

function createBakedFarField() {
  const w = 1600, h = 760;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const g = cv.getContext('2d');
  const rnd = makeRng(8191);
  const temps = ['#ffffff', '#e0f2fe', '#fef3c7', '#e9d5ff', '#a7f3d0', '#bae6fd'];

  // Subtle cosmic dust band (Milky Way arc)
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 24; i++) {
    const x = (i / 24) * w;
    const y = h * 0.44 + Math.sin((x / w) * TWO_PI) * (h * 0.14) + (rnd() - 0.5) * 60;
    const r = 90 + rnd() * 110;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, i % 2 ? 'rgba(99, 102, 241, 0.045)' : 'rgba(56, 189, 248, 0.04)');
    gr.addColorStop(1, 'rgba(15, 23, 42, 0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, r, 0, TWO_PI); g.fill();
  }
  g.restore();

  // 580 distant static stars & micro dust
  for (let i = 0; i < 580; i++) {
    const milky = i < 240;
    const x = rnd() * w;
    const bandY = h * 0.44 + Math.sin((x / w) * TWO_PI) * (h * 0.14);
    const y = milky ? bandY + (rnd() - 0.5) * (h * 0.34) : rnd() * h;
    const r = i % 19 === 0 ? 1.15 + rnd() * 0.55 : 0.4 + rnd() * 0.65;
    const al = milky ? 0.18 + rnd() * 0.38 : 0.14 + rnd() * 0.34;
    g.fillStyle = rgbaColor(temps[i % temps.length], al);
    g.beginPath(); g.arc(x, y, r, 0, TWO_PI); g.fill();
  }
  return cv;
}

export function createStarLayers() {
  const rnd = makeRng(15401);
  const temps = ['#ffffff', '#e0f2fe', '#fef3c7', '#e9d5ff', '#a7f3d0', '#bae6fd'];
  const mid = [];
  for (let i = 0; i < 190; i++) {
    mid.push({
      theta: rnd() * TWO_PI,
      phi: (rnd() - 0.5) * 1.44,
      depth: 0.45 + rnd() * 0.55,
      size: i % 10 === 0 ? 1.55 + rnd() * 0.9 : 0.75 + rnd() * 0.85,
      alpha: 0.32 + rnd() * 0.55,
      phase: rnd() * TWO_PI,
      speed: 0.55 + rnd() * 1.35,
      color: temps[i % temps.length],
      flare: i % 14 === 0
    });
  }
  const near = [];
  for (let i = 0; i < 28; i++) {
    near.push({
      x: rnd(), y: rnd(),
      vx: (rnd() - 0.5) * 0.0085,
      vy: -0.003 - rnd() * 0.006,
      size: 6 + rnd() * 11,
      alpha: 0.14 + rnd() * 0.24,
      phase: rnd() * TWO_PI,
      speed: 0.4 + rnd() * 0.8
    });
  }
  return { farCanvas: createBakedFarField(), mid, near };
}

export function drawSkyBackdrop(ctx, w, h, activeDef, cam, eco = false) {
  const t = cam.time;
  const wrap = (a) => ((a + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;
  const cxShift = (cam.cursorX || 0) * (eco ? 0 : 1);
  const cyShift = (cam.cursorY || 0) * (eco ? 0 : 1);

  // Deep space base gradient
  const bg = ctx.createRadialGradient(
    w * cam.focusRatio + cam.panX * 0.12 - cxShift * 18,
    h * 0.38 + cam.panY * 0.12 - cyShift * 14,
    24, w * 0.5, h * 0.5, Math.max(w, h) * 0.92
  );
  bg.addColorStop(0, '#0f1830');
  bg.addColorStop(0.48, '#060b18');
  bg.addColorStop(1, '#02040a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  if (!cam.starLayers) cam.starLayers = createStarLayers();
  const { farCanvas, mid, near } = cam.starLayers;

  // Layer 1 (Far): baked cosmic dust & faint static stars (1-2 drawImage calls)
  const tileW = farCanvas.width;
  const tileH = Math.max(h + 80, farCanvas.height);
  const farOffX = (((-cam.yaw * 130 + cam.panX * 0.08 - cxShift * 14) % tileW) + tileW) % tileW;
  const farOffY = Math.max(-40, Math.min(40, -cam.pitch * 24 + cam.panY * 0.08 - cyShift * 10));
  ctx.save();
  ctx.globalAlpha = 0.88;
  for (let x = farOffX - tileW; x < w; x += tileW) {
    ctx.drawImage(farCanvas, x, farOffY - 40, tileW, tileH);
  }
  ctx.restore();

  // Subtle aurora ribbons
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const ribbons = [
    { y: 0.19, amp: 24, c: '#14b8a6', op: 0.055, spd: 0.2, shift: 0 },
    { y: 0.33, amp: 30, c: activeDef.nebula[0], op: 0.06, spd: 0.15, shift: 2.1 },
    { y: 0.5, amp: 22, c: '#6366f1', op: 0.042, spd: 0.12, shift: 4.0 }
  ];
  for (const rb of ribbons) {
    const baseY = h * rb.y - cam.pitch * 36 + cam.panY * 0.14 - cyShift * 12;
    const gr = ctx.createLinearGradient(0, baseY - 96, 0, baseY + 104);
    gr.addColorStop(0, rgbaColor(rb.c, 0));
    gr.addColorStop(0.46, rgbaColor(rb.c, rb.op));
    gr.addColorStop(0.72, rgbaColor(rb.c, rb.op * 0.4));
    gr.addColorStop(1, rgbaColor(rb.c, 0));
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.moveTo(0, baseY + 104);
    for (let x = 0; x <= w; x += 40) {
      const wave = Math.sin(x * 0.0042 + t * rb.spd + cam.yaw * 1.3 + rb.shift) * rb.amp
        + Math.cos(x * 0.0085 - t * rb.spd * 0.55 + rb.shift) * (rb.amp * 0.42);
      ctx.lineTo(x, baseY + wave - 48);
    }
    ctx.lineTo(w, baseY + 104);
    ctx.closePath();
    ctx.fill();
  }

  // Layer 2 (Mid): asynchronously twinkling stars with medium parallax
  const fov = Math.max(w, h) * (0.76 + cam.zoom * 0.52 - cam.overview * 0.12);
  const midCount = eco ? 95 : mid.length;
  for (let i = 0; i < midCount; i++) {
    const s = mid[i];
    const rel = wrap(s.theta - cam.yaw * (0.62 + s.depth * 0.38));
    if (Math.abs(rel) > 1.45) continue;
    const par = 0.18 + s.depth * 0.24;
    const sx = w * cam.focusRatio + Math.sin(rel) * fov * (0.86 + s.depth * 0.32) + cam.panX * par - cxShift * (22 + s.depth * 18);
    const sy = h * 0.44 + (s.phi - cam.pitch * 0.42 * s.depth) * h * (0.76 + cam.zoom * 0.44) + cam.panY * par - cyShift * (16 + s.depth * 12);
    if (sx < -12 || sx > w + 12 || sy < -12 || sy > h + 12) continue;
    const tw = 0.45 + 0.55 * Math.sin(t * s.speed + s.phase);
    const al = s.alpha * tw;
    const r = s.size * (0.85 + cam.zoom * 0.26 * s.depth);
    ctx.fillStyle = rgbaColor(s.color, al);
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, TWO_PI); ctx.fill();
    if (s.flare && tw > 0.78) {
      ctx.strokeStyle = rgbaColor(s.color, al * 0.45);
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.moveTo(sx - r * 3.1, sy); ctx.lineTo(sx + r * 3.1, sy);
      ctx.moveTo(sx, sy - r * 3.1); ctx.lineTo(sx, sy + r * 3.1);
      ctx.stroke();
    }
  }

  // Layer 3 (Near): soft drifting light motes with deepest parallax
  const dust = getDustSprite();
  const nearCount = eco ? 12 : near.length;
  for (let i = 0; i < nearCount; i++) {
    const p = near[i];
    const ux = ((p.x + t * p.vx - cam.yaw * 0.22 + cam.panX * 0.0005 - cxShift * 0.055) % 1 + 1) % 1;
    const uy = ((p.y + t * p.vy + cam.panY * 0.0005 - cyShift * 0.04) % 1 + 1) % 1;
    const pulse = 0.62 + 0.38 * Math.sin(t * p.speed + p.phase);
    ctx.globalAlpha = p.alpha * pulse;
    const sz = p.size * (1 + cam.zoom * 0.25);
    ctx.drawImage(dust, ux * w - sz / 2, uy * h - sz / 2, sz, sz);
  }
  ctx.globalAlpha = 1;

  // Occasional shooting meteors
  for (const m of cam.meteors) {
    const mg = ctx.createLinearGradient(m.x, m.y, m.x - m.vx * 0.14, m.y - m.vy * 0.14);
    mg.addColorStop(0, `rgba(255,255,255,${m.life * 0.85})`);
    mg.addColorStop(1, 'rgba(186,230,253,0)');
    ctx.strokeStyle = mg; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(m.x - m.vx * 0.14, m.y - m.vy * 0.14); ctx.stroke();
  }
  ctx.restore();
}

export function drawSkyrimHorizon(ctx, w, h, cam, accentColor) {
  const { yaw, zoom, overview, time: t } = cam;
  const ridgeVis = Math.max(0, 1 - zoom * 0.9 - overview * 0.82);
  const drop = zoom * 115 + overview * 85;

  // Distant Skyrim mountain silhouettes in Panorama mode
  if (ridgeVis > 0.02) {
    ctx.save();
    ctx.globalAlpha = ridgeVis;
    const ridges = [
      { baseY: h * 0.85 + drop, amp: 32, freq: 0.0055, par: 0.72, fill: '#050814' },
      { baseY: h * 0.91 + drop, amp: 22, freq: 0.0085, par: 1.12, fill: '#03050d' }
    ];
    for (const r of ridges) {
      ctx.beginPath();
      ctx.moveTo(0, h + 10);
      for (let x = 0; x <= w + 28; x += 28) {
        const a = x * r.freq + yaw * r.par * 2.4;
        const peak = Math.sin(a) * r.amp + Math.sin(a * 2.3 + 1.1) * (r.amp * 0.45) + Math.cos(a * 4.7) * (r.amp * 0.18);
        ctx.lineTo(x, r.baseY - Math.abs(peak));
      }
      ctx.lineTo(w, h + 10);
      ctx.closePath();
      ctx.fillStyle = r.fill;
      ctx.fill();
    }
    ctx.restore();
  }

  // Persistent Skyrim-style atmospheric bottom mist tinted by active sphere (grounds the bottom HUD in all modes)
  ctx.save();
  const hazeH = Math.max(150, h * (0.28 - overview * 0.05));
  const mistTop = h - hazeH;
  const mist = ctx.createLinearGradient(0, mistTop, 0, h);
  mist.addColorStop(0, 'rgba(4, 8, 20, 0)');
  mist.addColorStop(0.42, rgbaColor(accentColor, 0.095 - overview * 0.025));
  mist.addColorStop(0.78, rgbaColor(accentColor, 0.14 - overview * 0.03));
  mist.addColorStop(1, 'rgba(2, 4, 10, 0.86)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, mistTop, w, hazeH + 4);

  ctx.globalCompositeOperation = 'lighter';
  const focusX = w * cam.focusRatio;
  const glow = ctx.createRadialGradient(focusX, h + 16, 12, focusX, h, Math.min(w * 0.52, 420));
  glow.addColorStop(0, rgbaColor(accentColor, 0.16 - overview * 0.04));
  glow.addColorStop(0.55, rgbaColor(accentColor, 0.055));
  glow.addColorStop(1, rgbaColor(accentColor, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, mistTop, w, hazeH + 4);

  // Soft drifting mist ribbon along horizon
  const by = h - 54 + drop * 0.25;
  const gr = ctx.createLinearGradient(0, by - 44, 0, by + 34);
  gr.addColorStop(0, 'rgba(148, 163, 184, 0)');
  gr.addColorStop(0.5, rgbaColor(accentColor, 0.065));
  gr.addColorStop(1, 'rgba(148, 163, 184, 0)');
  ctx.fillStyle = gr;
  ctx.beginPath();
  ctx.moveTo(0, by + 34);
  for (let x = 0; x <= w + 32; x += 32) {
    const wv = Math.sin(x * 0.0055 + t * 0.2 + yaw * 1.6) * 12;
    ctx.lineTo(x, by + wv - 22);
  }
  ctx.lineTo(w, by + 34);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
