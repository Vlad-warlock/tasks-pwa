// Дані 8 унікальних 3D-сузірʼїв, небесні силуети, міні-емблеми та Web Audio космічний звук
import { KOVCHEG_STATS, STAT_MAP, normalizeRoadmap } from './kovcheg-store.js';

export const CONSTELLATIONS = {
  body: {
    name: 'Сузірʼя Щита',
    nebula: ['#10b981', '#06b6d4'],
    stars: [
      [0, -0.88, 0.14], [0.74, -0.36, -0.08], [0, 0.92, 0.18], [-0.74, -0.36, -0.06],
      [0.52, 0.34, 0.08], [-0.52, 0.34, 0.06], [0, -0.1, 0.24], [0, 0.36, -0.1]
    ],
    edges: [[0, 1], [1, 4], [4, 2], [2, 5], [5, 3], [3, 0], [0, 6], [6, 2], [3, 6], [6, 1]],
    silhouette: [
      [[0, -0.98], [0.84, -0.44], [0.62, 0.42], [0, 1.02], [-0.62, 0.42], [-0.84, -0.44], [0, -0.98]],
      [[0, -0.68], [0, 0.68]],
      [[-0.45, -0.12], [0.45, -0.12]]
    ]
  },
  finance: {
    name: 'Сузірʼя Корони',
    nebula: ['#f59e0b', '#ea580c'],
    stars: [
      [-0.86, -0.44, -0.1], [0, -0.94, 0.24], [0.86, -0.44, -0.08], [0.66, 0.56, 0.12],
      [-0.66, 0.56, 0.1], [0, 0.14, 0.22], [-0.38, -0.12, -0.04], [0.38, -0.12, -0.04]
    ],
    edges: [[4, 0], [0, 6], [6, 1], [1, 7], [7, 2], [2, 3], [3, 4], [1, 5], [5, 3], [5, 4]],
    silhouette: [
      [[-0.76, 0.64], [-0.94, -0.48], [-0.38, -0.04], [0, -1.04], [0.38, -0.04], [0.94, -0.48], [0.76, 0.64], [-0.76, 0.64]],
      [[-0.68, 0.44], [0.68, 0.44]]
    ]
  },
  craft: {
    name: 'Сузірʼя Стріли',
    nebula: ['#a855f7', '#d946ef'],
    stars: [
      [-0.86, 0.18, -0.12], [0.02, -0.08, 0.2], [0.94, 0, 0.26], [0.16, -0.78, -0.08],
      [0.16, 0.78, -0.06], [-0.46, -0.48, 0.08], [-0.46, 0.54, 0.06], [0.48, 0, 0.16]
    ],
    edges: [[0, 1], [1, 7], [7, 2], [2, 3], [3, 1], [2, 4], [4, 1], [5, 0], [6, 0]],
    silhouette: [
      [[-0.96, 0.08], [1.04, 0]],
      [[0.12, -0.86], [1.04, 0], [0.12, 0.86], [0.36, 0], [0.12, -0.86]],
      [[-0.56, -0.52], [-0.26, 0.04], [-0.56, 0.58]]
    ]
  },
  intellect: {
    name: 'Сузірʼя Сови',
    nebula: ['#38bdf8', '#2563eb'],
    stars: [
      [-0.86, -0.34, -0.1], [0, -0.76, 0.22], [0.86, -0.34, -0.08], [0, 0.82, 0.16],
      [-0.56, 0.34, 0.08], [0.56, 0.34, 0.08], [-0.28, -0.18, 0.24], [0.28, -0.18, 0.24]
    ],
    edges: [[0, 1], [1, 2], [0, 4], [4, 3], [3, 5], [5, 2], [1, 6], [1, 7], [6, 3], [7, 3], [6, 7]],
    silhouette: [
      [[0, -0.92], [0.98, -0.38], [0.64, 0.44], [0, 0.94], [-0.64, 0.44], [-0.98, -0.38], [0, -0.92]],
      [[-0.36, -0.22], [-0.14, -0.12], [-0.36, -0.04]],
      [[0.36, -0.22], [0.14, -0.12], [0.36, -0.04]]
    ]
  },
  discipline: {
    name: 'Сузірʼя Меча',
    nebula: ['#818cf8', '#38bdf8'],
    stars: [
      [0, -0.96, 0.26], [0, -0.14, 0.14], [0, 0.54, 0.18], [0, 0.96, -0.06],
      [-0.74, 0.42, -0.12], [0.74, 0.42, -0.1], [-0.24, -0.48, 0.06], [0.24, -0.48, 0.06]
    ],
    edges: [[0, 1], [1, 2], [2, 3], [4, 2], [2, 5], [0, 6], [6, 1], [0, 7], [7, 1]],
    silhouette: [
      [[0, -1.06], [0.22, -0.52], [0.14, 0.42], [-0.14, 0.42], [-0.22, -0.52], [0, -1.06]],
      [[-0.86, 0.42], [0.86, 0.42]],
      [[0, 0.42], [0, 1.02]]
    ]
  },
  social: {
    name: 'Сузірʼя Мосту',
    nebula: ['#fb7185', '#f472b6'],
    stars: [
      [-0.88, 0.14, -0.1], [-0.36, -0.68, 0.2], [0.36, -0.68, 0.2], [0.88, 0.14, -0.1],
      [0, 0.82, 0.24], [-0.48, 0.44, 0.08], [0.48, 0.44, 0.08], [0, -0.22, 0.12]
    ],
    edges: [[0, 1], [1, 7], [7, 2], [2, 3], [0, 5], [5, 4], [4, 6], [6, 3], [1, 2]],
    silhouette: [
      [[-0.96, 0.14], [-0.42, -0.78], [0, -0.28], [0.42, -0.78], [0.96, 0.14], [0, 0.94], [-0.96, 0.14]]
    ]
  },
  home: {
    name: 'Сузірʼя Дому',
    nebula: ['#14b8a6', '#eab308'],
    stars: [
      [0, -0.92, 0.24], [0.82, -0.12, 0.08], [0.64, 0.76, -0.08], [-0.64, 0.76, -0.08],
      [-0.82, -0.12, 0.08], [0, 0.16, 0.22], [0, 0.76, 0.06], [0.46, -0.5, -0.12]
    ],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0], [4, 1], [0, 5], [5, 6]],
    silhouette: [
      [[-0.94, -0.08], [0, -1.02], [0.94, -0.08]],
      [[-0.7, -0.08], [-0.7, 0.84], [0.7, 0.84], [0.7, -0.08]],
      [[-0.22, 0.84], [-0.22, 0.26], [0.22, 0.26], [0.22, 0.84]]
    ]
  },
  energy: {
    name: 'Сузірʼя Фенікса',
    nebula: ['#34d399', '#22d3ee'],
    stars: [
      [-0.94, -0.52, -0.14], [0, -0.82, 0.24], [0.94, -0.52, -0.14], [0, 0.9, 0.18],
      [-0.64, 0.24, 0.08], [0.64, 0.24, 0.08], [0, -0.08, 0.26], [-0.32, 0.56, -0.06]
    ],
    edges: [[0, 6], [6, 2], [1, 6], [6, 3], [0, 4], [4, 6], [2, 5], [5, 6], [4, 7], [7, 3]],
    silhouette: [
      [[-1.04, -0.58], [-0.34, -0.16], [0, -0.94], [0.34, -0.16], [1.04, -0.58], [0.68, 0.32], [0, 0.06], [-0.68, 0.32], [-1.04, -0.58]],
      [[0, 0.06], [-0.34, 0.68], [0, 0.98], [0.34, 0.68], [0, 0.06]]
    ]
  }
};

export function getHorizonStarStatus(cell) {
  const goals = Array.isArray(cell?.goals) ? cell.goals : [];
  const total = goals.length;
  const done = goals.filter((g) => g.done).length;
  return { total, done, filled: Boolean(cell?.vision || total > 0), completed: total > 0 && done === total };
}

export function renderMiniConstellation(statKey, kov, horizons, size = 48) {
  const st = STAT_MAP[statKey] || KOVCHEG_STATS[0];
  const def = CONSTELLATIONS[st.key] || CONSTELLATIONS.body;
  const rm = normalizeRoadmap(kov?.roadmap)[st.key] || {};
  const cx = 28, cy = 28, sc = 19;
  const pts = def.stars.map(([u, v]) => [cx + u * sc, cy + v * sc]);
  const edges = def.edges.map(([a, b]) =>
    `<line x1="${pts[a][0].toFixed(1)}" y1="${pts[a][1].toFixed(1)}" x2="${pts[b][0].toFixed(1)}" y2="${pts[b][1].toFixed(1)}" stroke="${st.color}" stroke-width="1.25" stroke-opacity="0.76" />`
  ).join('');
  const dots = pts.map(([x, y], i) => {
    const h = horizons[i];
    const info = h ? getHorizonStarStatus(rm[h.id]) : null;
    const r = info?.completed ? 2.9 : info?.filled ? 2.3 : h ? 1.8 : 1.1;
    const fill = info?.filled || info?.completed ? '#ffffff' : st.color;
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${fill}" opacity="${h ? '0.96' : '0.45'}" />`;
  }).join('');
  return `
    <svg class="cst-mini-svg" width="${size}" height="${size}" viewBox="0 0 56 56" aria-hidden="true">
      <circle cx="28" cy="28" r="22" fill="${st.color}" opacity="0.18" />
      ${edges}${dots}
    </svg>`;
}

let celestialCtx = null;

export function rgbaColor(hex, alpha) {
  const h = String(hex || '#38bdf8').replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

export function createStarfield(count = 900) {
  let seed = 8191;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const temps = ['#ffffff', '#e0f2fe', '#fef3c7', '#e9d5ff', '#a7f3d0', '#bae6fd'];
  const list = [];
  for (let i = 0; i < count; i++) {
    const milky = i < count * 0.4;
    const theta = rnd() * Math.PI * 2;
    const phi = milky ? Math.sin(theta * 1.5) * 0.28 + (rnd() - 0.5) * 0.36 : (rnd() - 0.5) * 1.48;
    list.push({
      theta, phi,
      depth: 0.25 + rnd() * 1.0,
      size: i % 15 === 0 ? 1.7 + rnd() * 1.3 : 0.5 + rnd() * 1.15,
      alpha: milky ? 0.35 + rnd() * 0.6 : 0.28 + rnd() * 0.68,
      phase: rnd() * Math.PI * 2,
      speed: 0.9 + rnd() * 2.4,
      color: temps[i % temps.length],
      flare: i % 18 === 0
    });
  }
  return list;
}

export function createNebulaSprite(c1, c2) {
  const cv = document.createElement('canvas');
  cv.width = 256; cv.height = 256;
  const g = cv.getContext('2d');
  let s = c1.charCodeAt(1) * 137 + c2.charCodeAt(2) * 53;
  const rnd = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  g.globalCompositeOperation = 'lighter';
  const blobs = [
    [128, 128, 118, c1, 0.34], [104, 112, 86, c2, 0.24],
    [156, 144, 84, c1, 0.22], [128, 92, 72, '#ffffff', 0.08]
  ];
  for (let i = 0; i < 12; i++) {
    const ang = rnd() * Math.PI * 2;
    const dist = 16 + rnd() * 68;
    blobs.push([128 + Math.cos(ang) * dist, 128 + Math.sin(ang) * dist, 30 + rnd() * 54, i % 2 ? c2 : c1, 0.09 + rnd() * 0.12]);
  }
  for (const [x, y, r, col, op] of blobs) {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, rgbaColor(col, op));
    gr.addColorStop(0.45, rgbaColor(col, op * 0.42));
    gr.addColorStop(1, rgbaColor(col, 0));
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  }
  return cv;
}

export function createFlareSprite(color) {
  const cv = document.createElement('canvas');
  cv.width = 96; cv.height = 96;
  const g = cv.getContext('2d');
  const cx = 48, cy = 48;
  g.globalCompositeOperation = 'lighter';
  const halo = g.createRadialGradient(cx, cy, 0, cx, cy, 44);
  halo.addColorStop(0, 'rgba(255,255,255,0.96)');
  halo.addColorStop(0.14, rgbaColor(color, 0.72));
  halo.addColorStop(0.42, rgbaColor(color, 0.2));
  halo.addColorStop(1, rgbaColor(color, 0));
  g.fillStyle = halo;
  g.beginPath(); g.arc(cx, cy, 44, 0, Math.PI * 2); g.fill();
  const drawRay = (rx, ry) => {
    const rg = g.createLinearGradient(cx - rx, cy - ry, cx + rx, cy + ry);
    rg.addColorStop(0, 'rgba(255,255,255,0)');
    rg.addColorStop(0.46, rgbaColor(color, 0.45));
    rg.addColorStop(0.5, 'rgba(255,255,255,0.98)');
    rg.addColorStop(0.54, rgbaColor(color, 0.45));
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.strokeStyle = rg; g.lineWidth = 1.6;
    g.beginPath(); g.moveTo(cx - rx, cy - ry); g.lineTo(cx + rx, cy + ry); g.stroke();
  };
  drawRay(42, 0); drawRay(0, 42);
  g.globalAlpha = 0.42; drawRay(18, 18); drawRay(18, -18);
  return cv;
}

export function drawMythicSilhouette(ctx, def, cx, cy, sc, color, alpha) {
  if (!def.silhouette || alpha <= 0.01) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.strokeStyle = rgbaColor(color, alpha * 0.14);
  ctx.lineWidth = 5;
  ctx.fillStyle = rgbaColor(color, alpha * 0.085);
  for (const poly of def.silhouette) {
    ctx.beginPath();
    poly.forEach(([u, v], idx) => {
      const px = cx + u * sc, py = cy + v * sc;
      if (idx === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    if (poly.length > 3) ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

export function drawAuroraAndBg(ctx, w, h, activeDef, cam) {
  const t = cam.time;
  const wrap = (a) => ((a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
  const bg = ctx.createRadialGradient(w * cam.focusRatio + cam.panX * 0.15, h * 0.42 + cam.panY * 0.15, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.9);
  bg.addColorStop(0, '#101933');
  bg.addColorStop(0.46, '#070c1a');
  bg.addColorStop(1, '#02040a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const ribbons = [
    { y: 0.2, amp: 28, c: '#14b8a6', op: 0.085, spd: 0.24, shift: 0 },
    { y: 0.34, amp: 36, c: activeDef.nebula[0], op: 0.08, spd: 0.18, shift: 1.9 },
    { y: 0.54, amp: 26, c: '#6366f1', op: 0.06, spd: 0.15, shift: 3.7 }
  ];
  for (const rb of ribbons) {
    const baseY = h * rb.y - cam.pitch * 45 + cam.panY * 0.18;
    const gr = ctx.createLinearGradient(0, baseY - 110, 0, baseY + 120);
    gr.addColorStop(0, rgbaColor(rb.c, 0));
    gr.addColorStop(0.45, rgbaColor(rb.c, rb.op));
    gr.addColorStop(0.7, rgbaColor(rb.c, rb.op * 0.45));
    gr.addColorStop(1, rgbaColor(rb.c, 0));
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.moveTo(0, baseY + 120);
    for (let x = 0; x <= w; x += 36) {
      const wave = Math.sin(x * 0.0045 + t * rb.spd + cam.yaw * 1.4 + rb.shift) * rb.amp
        + Math.cos(x * 0.009 - t * rb.spd * 0.6 + rb.shift) * (rb.amp * 0.45);
      ctx.lineTo(x, baseY + wave - 55);
    }
    ctx.lineTo(w, baseY + 120);
    ctx.closePath();
    ctx.fill();
  }

  if (!cam.bgStars) cam.bgStars = createStarfield(900);
  const fov = Math.max(w, h) * (0.74 + cam.zoom * 0.56 - cam.overview * 0.14);
  for (const s of cam.bgStars) {
    const rel = wrap(s.theta - cam.yaw * (0.55 + s.depth * 0.45));
    if (Math.abs(rel) > 1.45) continue;
    const par = 0.14 + s.depth * 0.28;
    const sx = w * cam.focusRatio + Math.sin(rel) * fov * (0.85 + s.depth * 0.36) + cam.panX * par;
    const sy = h * 0.46 + (s.phi - cam.pitch * 0.45 * s.depth) * h * (0.78 + cam.zoom * 0.5) + cam.panY * par;
    if (sx < -12 || sx > w + 12 || sy < -12 || sy > h + 12) continue;
    const tw = 0.55 + 0.45 * Math.sin(t * s.speed + s.phase);
    const al = s.alpha * tw;
    const r = s.size * (0.85 + cam.zoom * 0.32 * s.depth);
    ctx.fillStyle = rgbaColor(s.color, al);
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, Math.PI * 2); ctx.fill();
    if (s.flare && tw > 0.72) {
      ctx.strokeStyle = rgbaColor(s.color, al * 0.55);
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(sx - r * 3.2, sy); ctx.lineTo(sx + r * 3.2, sy);
      ctx.moveTo(sx, sy - r * 3.2); ctx.lineTo(sx, sy + r * 3.2);
      ctx.stroke();
    }
  }

  for (const m of cam.meteors) {
    const mg = ctx.createLinearGradient(m.x, m.y, m.x - m.vx * 0.14, m.y - m.vy * 0.14);
    mg.addColorStop(0, `rgba(255,255,255,${m.life * 0.9})`);
    mg.addColorStop(1, 'rgba(186,230,253,0)');
    ctx.strokeStyle = mg; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(m.x, m.y); ctx.lineTo(m.x - m.vx * 0.14, m.y - m.vy * 0.14); ctx.stroke();
  }
  ctx.restore();
}

export function drawSkyrimHorizonMist(ctx, w, h, yaw, zoom, overview, accentColor, t) {
  const drop = zoom * 125 + overview * 95;
  const vis = Math.max(0, 1 - zoom * 0.92 - overview * 0.85);
  if (vis <= 0.02) return;
  ctx.save();
  ctx.globalAlpha = vis;
  // Distant jagged Skyrim mountain ridges with yaw parallax
  const ridges = [
    { baseY: h * 0.85 + drop, amp: 34, freq: 0.0055, par: 0.75, fill: '#050814' },
    { baseY: h * 0.91 + drop, amp: 24, freq: 0.0085, par: 1.15, fill: '#03050d' }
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
  // Low drifting mountain mist / atmospheric haze along the horizon
  const mistTop = h * 0.68 + drop;
  const mist = ctx.createLinearGradient(0, mistTop, 0, h);
  mist.addColorStop(0, 'rgba(6, 12, 26, 0)');
  mist.addColorStop(0.45, rgbaColor(accentColor, 0.09));
  mist.addColorStop(0.82, 'rgba(9, 17, 34, 0.46)');
  mist.addColorStop(1, 'rgba(2, 4, 10, 0.88)');
  ctx.fillStyle = mist;
  ctx.fillRect(0, mistTop, w, h - mistTop + 4);
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 2; i++) {
    const by = h * (0.83 + i * 0.07) + drop;
    const gr = ctx.createLinearGradient(0, by - 46, 0, by + 34);
    gr.addColorStop(0, 'rgba(148, 163, 184, 0)');
    gr.addColorStop(0.5, rgbaColor(i === 0 ? accentColor : '#94a3b8', i === 0 ? 0.07 : 0.05));
    gr.addColorStop(1, 'rgba(148, 163, 184, 0)');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.moveTo(0, by + 34);
    for (let x = 0; x <= w + 32; x += 32) {
      const wv = Math.sin(x * 0.006 + t * (0.22 - i * 0.07) + yaw * 1.8 + i * 2) * 14;
      ctx.lineTo(x, by + wv - 24);
    }
    ctx.lineTo(w, by + 34);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function drawSkyLabel(ctx, text, x, y, { active = false, done = false, align = 'center' } = {}) {
  ctx.save();
  ctx.font = active ? '600 12px system-ui, -apple-system, sans-serif' : '500 11px system-ui, -apple-system, sans-serif';
  ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.lineWidth = 3.5; ctx.strokeStyle = 'rgba(3, 6, 15, 0.92)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = done ? '#86efac' : active ? '#fef08a' : '#e2e8f0';
  ctx.fillText(text, x, y);
  ctx.restore();
}

export function playCelestialChime(kind = 'star', enabled = true) {
  if (!enabled || typeof window === 'undefined') return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  try {
    if (!celestialCtx) celestialCtx = new AC();
    if (celestialCtx.state === 'suspended') celestialCtx.resume().catch(() => {});
    const t0 = celestialCtx.currentTime;
    const playTone = (freq, start, dur, peak, type = 'sine') => {
      const osc = celestialCtx.createOscillator();
      const gain = celestialCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(gain);
      gain.connect(celestialCtx.destination);
      osc.start(start);
      osc.stop(start + dur + 0.03);
    };

    if (kind === 'glide') {
      playTone(196, t0, 0.42, 0.028, 'triangle');
      playTone(293.66, t0 + 0.05, 0.5, 0.022, 'sine');
      playTone(440, t0 + 0.1, 0.55, 0.015, 'sine');
    } else if (kind === 'zoom') {
      playTone(146.83, t0, 0.65, 0.035, 'triangle');
      playTone(293.66, t0 + 0.06, 0.72, 0.026, 'sine');
      playTone(587.33, t0 + 0.14, 0.85, 0.02, 'sine');
    } else if (kind === 'supernova') {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => playTone(f, t0 + idx * 0.06, 0.9, 0.028, 'sine'));
    } else {
      playTone(587.33, t0, 0.42, 0.026, 'sine');
      playTone(880, t0 + 0.04, 0.48, 0.018, 'sine');
    }
  } catch (_) {}
}
