// Живі Canvas-сцени Ковчега: «Небо» (потоки/маршрути), 2.5D-камера Палуби та 3D 360° модель корабля
import { KOVCHEG_STATS } from './kovcheg-store.js';

let activeCleanup = null;
const camState = { yaw: -0.58, pitch: 0.42, zoom: 1.0, panX: 0, panY: 0, autoSpin: true };

const DECK_FX_POINTS = {
  discipline: { x: 0.50, y: 0.19, color: '#d4a853' }, intellect: { x: 0.24, y: 0.28, color: '#38bdf8' },
  body:       { x: 0.20, y: 0.65, color: '#f43f5e' }, finance:   { x: 0.35, y: 0.49, color: '#f59e0b' },
  craft:      { x: 0.65, y: 0.49, color: '#a855f7' }, home:      { x: 0.50, y: 0.81, color: '#60a5fa' },
  social:     { x: 0.76, y: 0.28, color: '#fb923c' }, energy:    { x: 0.80, y: 0.65, color: '#34d399' }
};

const SHIP_SECTOR_3D = {
  discipline: { x:  0.00, z: -0.05 }, intellect: { x: -0.52, z: -0.35 },
  body:       { x: -0.56, z:  0.34 }, finance:   { x: -0.18, z:  0.42 },
  craft:      { x:  0.22, z:  0.42 }, home:      { x:  0.00, z:  0.98 },
  social:     { x:  0.52, z: -0.35 }, energy:    { x:  0.56, z:  0.34 }
};

function getThemeColors() {
  const mode = document.body.dataset.themeMode || 'obsidian';
  if (mode === 'oled') return { hull: [14, 24, 30], trim: '#00e5a0', ring: 'rgba(0,229,160,0.22)' };
  if (mode === 'brass') return { hull: [48, 34, 24], trim: '#e2b866', ring: 'rgba(226,184,102,0.24)' };
  if (mode === 'parchment') return { hull: [58, 42, 28], trim: '#e7c57c', ring: 'rgba(231,197,124,0.28)' };
  return { hull: [22, 32, 48], trim: '#d8af60', ring: 'rgba(216,175,96,0.24)' };
}

function fitCanvas(canvas) {
  const r = canvas.getBoundingClientRect();
  const w = Math.max(120, Math.floor(r.width));
  const h = Math.max(120, Math.floor(r.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
  if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

function quadPoint(u, p0, p1, p2, w, h) {
  const m = 1 - u;
  return {
    x: (m * m * p0[0] + 2 * m * u * p1[0] + u * u * p2[0]) / 900 * w,
    y: (m * m * p0[1] + 2 * m * u * p1[1] + u * u * p2[1]) / 220 * h
  };
}

// 1. BRIDGE LIVE SKY CANVAS (wind currents, route pulses, ship parallax)
function mountBridgeCanvas(viewport) {
  const canvas = viewport.querySelector('#kovBridgeCanvas');
  if (!canvas) return () => {};
  let rafId = 0, lastT = performance.now();
  const gusts = Array.from({ length: 20 }, () => ({
    x: Math.random(), y: 0.1 + Math.random() * 0.82,
    len: 32 + Math.random() * 64, v: 0.12 + Math.random() * 0.22, a: 0.08 + Math.random() * 0.18
  }));
  const pulses = [0, 0.33, 0.66];
  const routes = [[[190, 155], [340, 95], [470, 72]], [[470, 72], [610, 115], [745, 84]]];

  const draw = (now) => {
    rafId = 0;
    if (!canvas.isConnected) return;
    if (document.hidden) { rafId = requestAnimationFrame(draw); return; }
    const dt = Math.min(0.08, (now - lastT) / 1000);
    lastT = now;
    const { ctx, w, h } = fitCanvas(canvas);
    const pal = getThemeColors();
    ctx.clearRect(0, 0, w, h);

    ctx.lineCap = 'round';
    for (const g of gusts) {
      g.x -= g.v * dt;
      if (g.x < -0.15) { g.x = 1.12; g.y = 0.08 + Math.random() * 0.84; }
      const gx = g.x * w, gy = g.y * h;
      const grad = ctx.createLinearGradient(gx, gy, gx + g.len, gy);
      grad.addColorStop(0, 'transparent'); grad.addColorStop(0.5, pal.ring); grad.addColorStop(1, 'transparent');
      ctx.strokeStyle = grad; ctx.lineWidth = 1.2; ctx.globalAlpha = g.a * 2.2;
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx + g.len, gy); ctx.stroke();
    }

    ctx.globalAlpha = 0.9;
    for (let i = 0; i < pulses.length; i++) {
      pulses[i] = (pulses[i] + dt * 0.24) % 1;
      for (const [p0, p1, p2] of routes) {
        const pt = quadPoint(pulses[i], p0, p1, p2, w, h);
        const rg = ctx.createRadialGradient(pt.x, pt.y, 0.5, pt.x, pt.y, 8);
        rg.addColorStop(0, '#ffffff'); rg.addColorStop(0.4, pal.trim); rg.addColorStop(1, 'transparent');
        ctx.fillStyle = rg;
        ctx.beginPath(); ctx.arc(pt.x, pt.y, 8, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    rafId = requestAnimationFrame(draw);
  };
  rafId = requestAnimationFrame(draw);

  const shipEl = viewport.querySelector('.kov-ship-wrap');
  const onMove = (e) => {
    if (!shipEl) return;
    const r = viewport.getBoundingClientRect();
    shipEl.style.setProperty('--ship-px', `${(((e.clientX - r.left) / (r.width || 1) - 0.5) * 14).toFixed(1)}px`);
    shipEl.style.setProperty('--ship-py', `${(((e.clientY - r.top) / (r.height || 1) - 0.5) * 8).toFixed(1)}px`);
  };
  const onLeave = () => { if (shipEl) { shipEl.style.setProperty('--ship-px', '0px'); shipEl.style.setProperty('--ship-py', '0px'); } };
  viewport.addEventListener('pointermove', onMove, { passive: true });
  viewport.addEventListener('pointerleave', onLeave);

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    viewport.removeEventListener('pointermove', onMove);
    viewport.removeEventListener('pointerleave', onLeave);
  };
}

// 2. DECK 2.5D INTERACTIVE CAMERA + LIVE FX OVERLAY
function mountDeckMap25D(mapEl, selectedStat) {
  const plane = mapEl.querySelector('.kov-ark-plane');
  const fxCanvas = mapEl.querySelector('#kovDeckFxCanvas');
  let dragging = false, sx = 0, sy = 0, baseX = 0, baseY = 0, tiltX = 0, tiltY = 0;

  const applyTransform = () => {
    if (!plane) return;
    const z = Math.max(1, Math.min(2.0, camState.zoom));
    const maxPan = (z - 1) * 180 + 24;
    camState.panX = Math.max(-maxPan, Math.min(maxPan, camState.panX));
    camState.panY = Math.max(-maxPan * 0.7, Math.min(maxPan * 0.7, camState.panY));
    plane.style.transform = `perspective(980px) translate3d(${camState.panX.toFixed(1)}px,${camState.panY.toFixed(1)}px,0) scale(${z.toFixed(2)}) rotateX(${tiltX.toFixed(2)}deg) rotateY(${tiltY.toFixed(2)}deg)`;
  };
  applyTransform();

  const onDown = (e) => {
    if (e.target.closest('button')) return;
    dragging = true; sx = e.clientX; sy = e.clientY; baseX = camState.panX; baseY = camState.panY;
    mapEl.classList.add('is-dragging');
  };
  const onMove = (e) => {
    const r = mapEl.getBoundingClientRect();
    tiltY = ((e.clientX - r.left) / (r.width || 1) - 0.5) * 8;
    tiltX = -((e.clientY - r.top) / (r.height || 1) - 0.5) * 6;
    if (dragging) { camState.panX = baseX + (e.clientX - sx); camState.panY = baseY + (e.clientY - sy); }
    applyTransform();
  };
  const onUp = () => { dragging = false; mapEl.classList.remove('is-dragging'); };
  const onLeave = () => { dragging = false; tiltX = 0; tiltY = 0; mapEl.classList.remove('is-dragging'); applyTransform(); };
  const onWheel = (e) => { e.preventDefault(); camState.zoom = Math.max(1, Math.min(2.0, camState.zoom + (e.deltaY < 0 ? 0.14 : -0.14))); applyTransform(); };
  const onCamBtn = (e) => {
    const c = e.target.closest('[data-cam]')?.dataset.cam;
    if (!c) return;
    if (c === 'in') camState.zoom = Math.min(2.0, camState.zoom + 0.22);
    else if (c === 'out') camState.zoom = Math.max(1.0, camState.zoom - 0.22);
    else if (c === 'reset') { camState.zoom = 1.0; camState.panX = 0; camState.panY = 0; tiltX = 0; tiltY = 0; }
    applyTransform();
  };

  mapEl.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerup', onUp);
  mapEl.addEventListener('pointerleave', onLeave);
  mapEl.addEventListener('wheel', onWheel, { passive: false });
  mapEl.addEventListener('click', onCamBtn);

  let rafId = 0;
  const embers = Array.from({ length: 16 }, () => ({
    x: 0.34 + (Math.random() - 0.5) * 0.08, y: 0.50 + (Math.random() - 0.5) * 0.06,
    vy: 0.03 + Math.random() * 0.04, phase: Math.random() * 6.28, r: 1.2 + Math.random() * 1.4
  }));

  const drawFx = (now) => {
    rafId = 0;
    if (!fxCanvas || !fxCanvas.isConnected) return;
    if (document.hidden) { rafId = requestAnimationFrame(drawFx); return; }
    const { ctx, w, h } = fitCanvas(fxCanvas);
    ctx.clearRect(0, 0, w, h);
    const t = now * 0.001;

    ctx.save();
    ctx.translate(w * 0.24, h * 0.28);
    ctx.rotate(-0.7 + Math.sin(t * 0.55) * 0.75);
    const beam = ctx.createLinearGradient(0, 0, w * 0.22, 0);
    beam.addColorStop(0, 'rgba(56, 189, 248, 0.28)'); beam.addColorStop(1, 'transparent');
    ctx.fillStyle = beam;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(w * 0.22, -h * 0.08); ctx.lineTo(w * 0.22, h * 0.08); ctx.closePath(); ctx.fill();
    ctx.restore();

    for (const em of embers) {
      em.y -= em.vy * 0.016;
      if (em.y < 0.22) { em.y = 0.52; em.x = 0.35 + (Math.random() - 0.5) * 0.07; }
      ctx.globalAlpha = Math.max(0, (em.y - 0.22) * 2.2);
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath(); ctx.arc((em.x + Math.sin(t * 2 + em.phase) * 0.01) * w, em.y * h, em.r, 0, Math.PI * 2); ctx.fill();
    }

    const sel = DECK_FX_POINTS[selectedStat] || DECK_FX_POINTS.discipline;
    const pulse = (t * 0.75) % 1;
    ctx.globalAlpha = (1 - pulse) * 0.65;
    ctx.strokeStyle = sel.color; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(sel.x * w, sel.y * h, 10 + pulse * 26, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = 1;
    rafId = requestAnimationFrame(drawFx);
  };
  if (fxCanvas) rafId = requestAnimationFrame(drawFx);

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    mapEl.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    mapEl.removeEventListener('pointerleave', onLeave);
    mapEl.removeEventListener('wheel', onWheel);
    mapEl.removeEventListener('click', onCamBtn);
  };
}

// 3. REAL-TIME 3D 360° FLYING SKYSHIP RENDERER (Pure Canvas 3D Projection + Z-Sorted Polygons)
function buildBoxFaces(cx, cy, cz, sx, sy, sz, rgb, accent) {
  const hx = sx / 2, hy = sy / 2, hz = sz / 2;
  const v = [
    [cx - hx, cy - hy, cz - hz], [cx + hx, cy - hy, cz - hz], [cx + hx, cy + hy, cz - hz], [cx - hx, cy + hy, cz - hz],
    [cx - hx, cy - hy, cz + hz], [cx + hx, cy - hy, cz + hz], [cx + hx, cy + hy, cz + hz], [cx - hx, cy + hy, cz + hz]
  ];
  return [
    { pts: [v[3], v[2], v[6], v[7]], rgb, shade: 1.15, accent },
    { pts: [v[0], v[1], v[2], v[3]], rgb, shade: 0.72 }, { pts: [v[5], v[4], v[7], v[6]], rgb, shade: 0.65 },
    { pts: [v[4], v[0], v[3], v[7]], rgb, shade: 0.85 }, { pts: [v[1], v[5], v[6], v[2]], rgb, shade: 0.92 }
  ];
}

function hexToRgb(hex) {
  const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex || '');
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [216, 175, 96];
}

function projectPoint(pt, yaw, pitch, cx, cy, scale) {
  const cY = Math.cos(yaw), sY = Math.sin(yaw), cP = Math.cos(pitch), sP = Math.sin(pitch);
  const x1 = pt[0] * cY - pt[2] * sY;
  const z1 = pt[0] * sY + pt[2] * cY;
  const y2 = pt[1] * cP - z1 * sP;
  const z2 = pt[1] * sP + z1 * cP;
  const f = 4.6 / Math.max(0.8, 4.6 - z2);
  return { x: cx + x1 * scale * f, y: cy - y2 * scale * f, z: z2 };
}

function mountDeck3DModel(mapEl, state, onSelectStat) {
  const canvas = mapEl.querySelector('#kovShip3dCanvas');
  if (!canvas) return () => {};
  const kov = state.kovcheg || {};
  const selectedStat = state.kovchegUi?.selectedStat || 'discipline';
  let dragging = false, moved = false, lx = 0, ly = 0, rafId = 0, hitNodes = [];

  const onDown = (e) => {
    if (e.target.closest('button')) return;
    dragging = true; moved = false; camState.autoSpin = false; lx = e.clientX; ly = e.clientY;
    mapEl.classList.add('is-dragging');
  };
  const onMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - lx, dy = e.clientY - ly;
    if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
    lx = e.clientX; ly = e.clientY;
    camState.yaw += dx * 0.0085;
    camState.pitch = Math.max(0.14, Math.min(1.18, camState.pitch + dy * 0.007));
  };
  const onUp = () => { dragging = false; mapEl.classList.remove('is-dragging'); };
  const onWheel = (e) => { e.preventDefault(); camState.zoom = Math.max(0.75, Math.min(1.85, camState.zoom + (e.deltaY < 0 ? 0.1 : -0.1))); };
  const onClick = (e) => {
    const c = e.target.closest('[data-cam]')?.dataset.cam;
    if (c) {
      if (c === 'in') camState.zoom = Math.min(1.85, camState.zoom + 0.18);
      else if (c === 'out') camState.zoom = Math.max(0.75, camState.zoom - 0.18);
      else if (c === 'reset') { camState.yaw = -0.58; camState.pitch = 0.42; camState.zoom = 1.0; camState.autoSpin = true; }
      return;
    }
    if (moved) return;
    const r = canvas.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    let best = null, bestD = 26;
    for (const node of hitNodes) { const d = Math.hypot(node.x - mx, node.y - my); if (d < bestD) { bestD = d; best = node.key; } }
    if (best && onSelectStat) onSelectStat(best);
  };

  mapEl.addEventListener('pointerdown', onDown);
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerup', onUp);
  mapEl.addEventListener('wheel', onWheel, { passive: false });
  mapEl.addEventListener('click', onClick);

  const draw = (now) => {
    rafId = 0;
    if (!canvas.isConnected) return;
    if (document.hidden) { rafId = requestAnimationFrame(draw); return; }
    if (camState.autoSpin && !dragging) camState.yaw += 0.0038;

    const { ctx, w, h } = fitCanvas(canvas);
    const pal = getThemeColors();
    const bob = Math.sin(now * 0.0014) * 0.05;
    const cx = w * 0.5, cy = h * 0.54, scale = Math.min(w, h) * 0.34 * camState.zoom;
    ctx.clearRect(0, 0, w, h);

    const bg = ctx.createRadialGradient(cx, cy, 10, cx, cy, Math.max(w, h) * 0.55);
    bg.addColorStop(0, pal.ring); bg.addColorStop(1, 'transparent');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);

    for (const rad of [1.55, 1.95]) {
      ctx.beginPath();
      for (let i = 0; i <= 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const p = projectPoint([Math.cos(a) * rad, -0.32, Math.sin(a) * rad], camState.yaw, camState.pitch, cx, cy, scale);
        if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
      }
      ctx.strokeStyle = pal.ring; ctx.lineWidth = rad > 1.7 ? 1 : 1.4;
      ctx.setLineDash(rad > 1.7 ? [4, 6] : []); ctx.stroke();
    }
    ctx.setLineDash([]);

    const faces = [], hullRgb = pal.hull, goldRgb = hexToRgb(pal.trim);
    faces.push(...buildBoxFaces(0, -0.06 + bob, 0.12, 1.45, 0.22, 1.55, hullRgb));
    faces.push(...buildBoxFaces(0, -0.22 + bob, 0.14, 1.05, 0.18, 1.25, hullRgb));
    const bowTip = [0, 0.04 + bob, -1.52], bL = [-0.72, 0.05 + bob, -0.65], bR = [0.72, 0.05 + bob, -0.65];
    const bKL = [-0.48, -0.26 + bob, -0.52], bKR = [0.48, -0.26 + bob, -0.52];
    faces.push({ pts: [bL, bR, bowTip], rgb: hullRgb, shade: 1.18, accent: pal.trim });
    faces.push({ pts: [bL, bowTip, bKL], rgb: hullRgb, shade: 0.78 }, { pts: [bR, bKR, bowTip], rgb: hullRgb, shade: 0.88 });
    faces.push(...buildBoxFaces(0, 0.06 + bob, 1.05, 1.12, 0.20, 0.56, hullRgb));
    faces.push(...buildBoxFaces(-0.96, -0.06 + bob, 0.24, 0.26, 0.18, 0.78, goldRgb));
    faces.push(...buildBoxFaces( 0.96, -0.06 + bob, 0.24, 0.26, 0.18, 0.78, goldRgb));

    const pins = [];
    for (const st of KOVCHEG_STATS) {
      const pos = SHIP_SECTOR_3D[st.key] || { x: 0, z: 0 };
      const bLvl = Math.max(1, Math.min(5, Number(kov.stats?.[st.key]?.buildingLvl) || 1));
      const th = 0.18 + bLvl * 0.095 + (st.key === 'discipline' ? 0.16 : 0);
      const tw = st.key === 'discipline' ? 0.28 : 0.22;
      const isSel = st.key === selectedStat;
      faces.push(...buildBoxFaces(pos.x, 0.06 + th / 2 + bob, pos.z, tw, th, tw, hexToRgb(st.color), isSel ? '#ffffff' : st.color));
      pins.push({ key: st.key, label: st.building, lvl: bLvl, color: st.color, isSel, ...projectPoint([pos.x, 0.14 + th + bob, pos.z], camState.yaw, camState.pitch, cx, cy, scale) });
    }

    const projected = faces.map((face) => {
      const pts = face.pts.map((p) => projectPoint(p, camState.yaw, camState.pitch, cx, cy, scale));
      return { face, pts, avgZ: pts.reduce((a, p) => a + p.z, 0) / pts.length };
    }).sort((a, b) => a.avgZ - b.avgZ);

    for (const { face, pts } of projected) {
      const [r, g, b] = face.rgb, s = face.shade || 1;
      ctx.fillStyle = `rgb(${Math.min(255, Math.round(r * s))},${Math.min(255, Math.round(g * s))},${Math.min(255, Math.round(b * s))})`;
      ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = face.accent || 'rgba(255,255,255,0.14)'; ctx.lineWidth = face.accent ? 1.2 : 0.7; ctx.stroke();
    }

    pins.sort((a, b) => a.z - b.z);
    hitNodes = pins;
    const compact = w < 420;
    ctx.font = compact ? '600 10px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif' : '600 11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    for (const p of pins) {
      ctx.beginPath(); ctx.arc(p.x, p.y, p.isSel ? 5.5 : 4, 0, Math.PI * 2);
      ctx.fillStyle = p.color; ctx.fill();
      if (p.isSel) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke(); }
      const txt = (compact && !p.isSel) ? `Р.${p.lvl}` : `${p.label} Р.${p.lvl}`;
      const tw = ctx.measureText(txt).width + (compact && !p.isSel ? 8 : 12), bx = p.x - tw / 2, by = p.y - 23;
      ctx.fillStyle = p.isSel ? 'rgba(15,23,42,0.94)' : 'rgba(10,15,26,0.76)';
      ctx.strokeStyle = p.isSel ? p.color : 'rgba(255,255,255,0.16)'; ctx.lineWidth = p.isSel ? 1.4 : 1;
      ctx.beginPath(); ctx.roundRect(bx, by, tw, 18, 5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = p.isSel ? '#ffffff' : '#e2e8f0';
      ctx.fillText(txt, p.x, by + 12.5);
    }
    rafId = requestAnimationFrame(draw);
  };
  rafId = requestAnimationFrame(draw);

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    mapEl.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    mapEl.removeEventListener('wheel', onWheel);
    mapEl.removeEventListener('click', onClick);
  };
}

export function cleanupKovcheg3d() {
  if (activeCleanup) { activeCleanup(); activeCleanup = null; }
}

export function mountKovcheg3d(rootEl, state, onSelectStat) {
  cleanupKovcheg3d();
  if (!rootEl || state?.activeView !== 'kovcheg') return;
  const cleanups = [];
  const viewport = rootEl.querySelector('.kov-viewport');
  if (viewport) cleanups.push(mountBridgeCanvas(viewport));
  const mapEl = rootEl.querySelector('.kov-ark-map');
  if (mapEl) {
    if (mapEl.dataset.deckMode === '3d') cleanups.push(mountDeck3DModel(mapEl, state, onSelectStat));
    else if (mapEl.dataset.deckMode === 'map') cleanups.push(mountDeckMap25D(mapEl, state.kovchegUi?.selectedStat || 'discipline'));
  }
  activeCleanup = () => cleanups.forEach((fn) => fn());
}
