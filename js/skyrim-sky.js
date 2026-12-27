// 3D-рушій зоряного неба у стилі Skyrim (60fps Canvas, адитивний bloom, туманності, 3D-паралакс і вліт камери)
import { KOVCHEG_STATS, getStatProgress, normalizeRoadmap } from './kovcheg-store.js';
import {
  CONSTELLATIONS, getHorizonStarStatus, playCelestialChime,
  rgbaColor, createStarfield, createNebulaSprite, createFlareSprite, drawMythicSilhouette, drawSkyLabel
} from './constellation-map.js';

const TWO_PI = Math.PI * 2;
const STAT_INDEX = Object.fromEntries(KOVCHEG_STATS.map((s, i) => [s.key, i]));
const wrapAngle = (a) => ((a + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;

const cam = {
  inited: false, yaw: 0, targetYaw: 0, pitch: 0, targetPitch: 0,
  zoom: 0, targetZoom: 0, overview: 0, targetOverview: 0,
  focusRatio: 0.38, targetFocusRatio: 0.38, time: 0,
  dragging: false, dragStartX: 0, dragMoved: false, dragBaseYaw: 0,
  hovered: null, lastWheelAt: 0, bursts: [], meteors: [],
  bgStars: null, nebulaCache: new Map(), flareCache: new Map()
};

let activeRaf = 0;
let activeCleanup = null;

function getNebula(c1, c2) {
  const key = `${c1}_${c2}`;
  if (!cam.nebulaCache.has(key)) cam.nebulaCache.set(key, createNebulaSprite(c1, c2));
  return cam.nebulaCache.get(key);
}

function getFlare(color) {
  if (!cam.flareCache.has(color)) cam.flareCache.set(color, createFlareSprite(color));
  return cam.flareCache.get(color);
}

export function spawnSupernovaBurst(x, y, color) {
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * TWO_PI + Math.random() * 0.25;
    const sp = 36 + Math.random() * 110;
    cam.bursts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, color, r: 1.4 + Math.random() * 2.2 });
  }
}

function drawAuroraAndBg(ctx, w, h, activeDef, t) {
  const bg = ctx.createRadialGradient(w * cam.focusRatio, h * 0.44, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.88);
  bg.addColorStop(0, '#101830');
  bg.addColorStop(0.48, '#070b18');
  bg.addColorStop(1, '#02040a');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const ribbons = [
    { y: 0.22, amp: 26, c: '#14b8a6', op: 0.085, spd: 0.24, shift: 0 },
    { y: 0.34, amp: 34, c: activeDef.nebula[0], op: 0.075, spd: 0.18, shift: 1.9 },
    { y: 0.58, amp: 28, c: '#6366f1', op: 0.065, spd: 0.15, shift: 3.7 }
  ];
  for (const rb of ribbons) {
    const baseY = h * rb.y - cam.pitch * 45;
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
  const fov = Math.max(w, h) * (0.72 + cam.zoom * 0.38 - cam.overview * 0.14);
  for (const s of cam.bgStars) {
    const rel = wrapAngle(s.theta - cam.yaw * (0.55 + s.depth * 0.45));
    if (Math.abs(rel) > 1.42) continue;
    const sx = w * cam.focusRatio + Math.sin(rel) * fov * (0.85 + s.depth * 0.32);
    const sy = h * 0.48 + (s.phi - cam.pitch * 0.42 * s.depth) * h * (0.78 + cam.zoom * 0.35);
    if (sx < -12 || sx > w + 12 || sy < -12 || sy > h + 12) continue;
    const tw = 0.55 + 0.45 * Math.sin(t * s.speed + s.phase);
    const al = s.alpha * tw;
    const r = s.size * (0.85 + cam.zoom * 0.25);
    ctx.fillStyle = rgbaColor(s.color, al);
    ctx.beginPath(); ctx.arc(sx, sy, r, 0, TWO_PI); ctx.fill();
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

function computeConstellationLayout(idx, w, h) {
  const isMobile = w < 640;
  const focusX = w * cam.focusRatio;
  const baseCy = h * (isMobile ? 0.44 : 0.46) - cam.pitch * 30;
  const rel = wrapAngle(idx * (TWO_PI / 8) - cam.yaw);
  const arcX = focusX + Math.sin(rel) * Math.min(w * 0.56, 520) * (1 + cam.zoom * 0.85);
  const arcY = baseCy + (1 - Math.cos(rel)) * 68;
  const depthFactor = Math.max(0, (Math.cos(rel) + 0.35) / 1.35);
  const arcScale = Math.min(w, h) * (isMobile ? 0.25 : 0.27) * (0.48 + depthFactor * 0.52) * (1 + cam.zoom * 0.42);
  const arcAlpha = Math.max(0, Math.min(1, (Math.cos(rel) + 0.28) * 1.15)) * (1 - cam.zoom * Math.min(1, Math.abs(rel) * 2.4));

  const ovAng = -Math.PI / 2 + idx * (TWO_PI / 8);
  const ovX = focusX + Math.cos(ovAng) * Math.min(w * (cam.focusRatio < 0.45 ? 0.225 : 0.33), 228);
  const ovY = h * 0.405 + Math.sin(ovAng) * Math.min(h * 0.245, 146);
  const ovScale = Math.min(w, h) * (isMobile ? 0.075 : 0.084);
  const ov = cam.overview;
  return {
    cx: arcX * (1 - ov) + ovX * ov, cy: arcY * (1 - ov) + ovY * ov,
    sc: arcScale * (1 - ov) + ovScale * ov,
    alpha: Math.max(0.02, arcAlpha * (1 - ov) + 0.96 * ov), rel
  };
}

function renderGoalSatellites(ctx, hits, { w, h, rightSafe, st, hObj, cell, sx, sy, cy, alpha, isActStar, flare, goldFlare }) {
  const zAl = Math.min(1, (cam.zoom - 0.25) / 0.55) * alpha;
  const nearLeft = sx < 230, nearRight = sx > rightSafe - 230;
  const baseAng = nearLeft ? -Math.PI * 0.32 : nearRight ? -Math.PI * 0.68 : Math.atan2(sy - cy, sx - w * cam.focusRatio);
  const shown = cell.goals.slice(0, isActStar ? 8 : 3);
  const spread = Math.min(Math.PI * 0.85, Math.max(0.55, shown.length * 0.42));
  const satR = (isActStar ? 78 : 38) * (0.72 + cam.zoom * 0.28);
  shown.forEach((g, gi) => {
    const off = shown.length === 1 ? 0 : -spread / 2 + (gi * spread) / (shown.length - 1);
    const gx = Math.max(36, Math.min(rightSafe - 36, sx + Math.cos(baseAng + off) * satR));
    const gy = Math.max(58, Math.min(h - 96, sy + Math.sin(baseAng + off) * satR));
    const gCol = g.done ? '#34d399' : st.color;
    const gHov = cam.hovered?.kind === 'goal' && cam.hovered.goalId === g.id;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgbaColor(gCol, zAl * (isActStar ? 0.62 : 0.25));
    ctx.lineWidth = isActStar ? 1.15 : 0.8;
    ctx.setLineDash([3, 3]);
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(gx, gy); ctx.stroke();
    ctx.setLineDash([]);
    const fs = gHov ? 36 : g.done ? 30 : 24;
    ctx.globalAlpha = zAl;
    ctx.drawImage(g.done ? goldFlare : flare, gx - fs / 2, gy - fs / 2, fs, fs);
    ctx.restore();
    if (isActStar && zAl > 0.5) {
      const shortG = g.text.length > 24 ? `${g.text.slice(0, 22)}…` : g.text;
      const align = nearLeft ? 'left' : nearRight ? 'right' : (gx < sx - 10 ? 'right' : gx > sx + 10 ? 'left' : 'center');
      const tx = gx + (align === 'left' ? 13 : align === 'right' ? -13 : 0);
      const ty = gy + (align === 'center' ? (gy < sy ? -14 : 16) : 0);
      drawSkyLabel(ctx, shortG, tx, ty, { active: gHov, done: g.done, align });
    }
    hits.push({ kind: 'goal', stat: st.key, horizon: hObj.id, goalId: g.id, x: gx, y: gy, r: 15, color: gCol, priority: 4 });
  });
}

function renderSkyFrame(canvas, ctx, stateCtx) {
  const { kov, horizons, selectedStat, selectedHorizon } = stateCtx;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || 720, h = canvas.clientHeight || 540;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const rightSafe = (!stateCtx.inspectorCollapsed && w >= 920) ? w - 412 : w;
  const activeDef = CONSTELLATIONS[selectedStat] || CONSTELLATIONS.finance;
  const rm = normalizeRoadmap(kov?.roadmap);
  drawAuroraAndBg(ctx, w, h, activeDef, cam.time);

  const hits = [];
  const order = KOVCHEG_STATS.map((st, idx) => ({ st, idx, lay: computeConstellationLayout(idx, w, h) }))
    .sort((a, b) => (a.st.key === selectedStat ? 1 : b.st.key === selectedStat ? -1 : a.lay.alpha - b.lay.alpha));

  for (const { st, idx, lay } of order) {
    if (lay.alpha < 0.05) continue;
    const def = CONSTELLATIONS[st.key] || CONSTELLATIONS.body;
    const prog = getStatProgress(kov?.stats?.[st.key]?.xp || 0);
    const isSel = st.key === selectedStat;
    const sphereRm = rm[st.key] || {};
    const { cx, cy, sc, alpha } = lay;

    const neb = getNebula(def.nebula[0], def.nebula[1]);
    const nebSize = sc * (2.6 + Math.min(0.65, (prog.level - 1) * 0.14) + (isSel ? 0.35 : 0));
    const nebOp = alpha * Math.min(0.95, 0.3 + (prog.level - 1) * 0.1 + (isSel ? 0.34 : 0));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let l = 0; l < 2; l++) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(cam.time * (l === 0 ? 0.035 : -0.025) + idx + l * 1.4);
      ctx.globalAlpha = nebOp * (l === 0 ? 0.72 : 0.45);
      const sz = nebSize * (l === 0 ? 1 : 0.78);
      ctx.drawImage(neb, -sz / 2, -sz / 2, sz, sz);
      ctx.restore();
    }
    ctx.restore();

    const silOp = alpha * (isSel ? 0.28 + Math.min(0.18, prog.level * 0.04) : 0.1) * (1 - cam.overview * 0.55);
    drawMythicSilhouette(ctx, def, cx, cy, sc * 0.96, def.nebula[0], silOp);

    const pts = def.stars.map(([u, v, z]) => [
      cx + (u + z * Math.sin(lay.rel * 0.9 + cam.pitch * 0.3)) * sc,
      cy + (v + z * cam.pitch * 0.45) * sc
    ]);

    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const [a, b] of def.edges) {
      const [x1, y1] = pts[a], [x2, y2] = pts[b];
      ctx.strokeStyle = rgbaColor(st.color, alpha * (isSel ? 0.24 : 0.12));
      ctx.lineWidth = isSel ? 4.2 : 2.2;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.strokeStyle = rgbaColor(isSel ? '#f8fafc' : st.color, alpha * (isSel ? 0.62 : 0.36));
      ctx.lineWidth = isSel ? 1.1 : 0.85;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      if (isSel) {
        const p = (cam.time * 0.36 + (a * 0.19 + b * 0.13)) % 1;
        ctx.fillStyle = rgbaColor('#ffffff', alpha * 0.9);
        ctx.beginPath(); ctx.arc(x1 + (x2 - x1) * p, y1 + (y2 - y1) * p, 2.1, 0, TWO_PI); ctx.fill();
      }
    }
    ctx.restore();

    hits.push({ kind: 'sphere', stat: st.key, x: cx, y: cy, r: Math.max(46, sc * 1.05), priority: 1 });

    const flare = getFlare(st.color), goldFlare = getFlare('#fde047');
    pts.forEach(([sx, sy], sIdx) => {
      const hObj = horizons[sIdx] || null;
      if (!hObj) {
        const ms = isSel ? 18 : 11;
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha * (isSel ? 0.72 : 0.42);
        ctx.drawImage(flare, sx - ms / 2, sy - ms / 2, ms, ms);
        ctx.restore();
        return;
      }
      const cell = sphereRm[hObj.id] || { vision: '', goals: [] };
      const stInfo = getHorizonStarStatus(cell);
      const isActStar = isSel && hObj.id === selectedHorizon;
      const isHov = cam.hovered?.kind === 'star' && cam.hovered.stat === st.key && cam.hovered.horizon === hObj.id;

      if (isSel && cam.zoom > 0.25 && cell.goals.length) {
        renderGoalSatellites(ctx, hits, { w, h, rightSafe, st, hObj, cell, sx, sy, cy, alpha, isActStar, flare, goldFlare });
      }

      const pulse = 0.88 + 0.12 * Math.sin(cam.time * 2.6 + sIdx * 1.1);
      const baseSpr = (stInfo.completed ? 66 : stInfo.filled ? 52 : isActStar ? 46 : 30)
        * (isSel ? 1 + cam.zoom * 0.26 : 0.74) * (isHov ? 1.24 : 1) * pulse * (1 - cam.overview * 0.3);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * (stInfo.filled || stInfo.completed || isActStar || isHov ? 0.96 : 0.56);
      ctx.drawImage(stInfo.completed ? goldFlare : flare, sx - baseSpr / 2, sy - baseSpr / 2, baseSpr, baseSpr);
      if (stInfo.completed) {
        ctx.save(); ctx.translate(sx, sy); ctx.rotate(cam.time * 0.55);
        ctx.strokeStyle = rgbaColor('#fef08a', alpha * 0.78); ctx.lineWidth = 1.1;
        const rr = baseSpr * 0.34;
        ctx.beginPath(); ctx.moveTo(-rr, 0); ctx.lineTo(rr, 0); ctx.moveTo(0, -rr); ctx.lineTo(0, rr); ctx.stroke();
        ctx.restore();
      }
      if (isActStar || isHov) {
        ctx.save(); ctx.translate(sx, sy); ctx.rotate(cam.time * 0.8);
        ctx.strokeStyle = rgbaColor(isActStar ? '#fef08a' : '#ffffff', alpha * 0.86);
        ctx.lineWidth = 1.25; ctx.setLineDash([4, 4]);
        ctx.beginPath(); ctx.arc(0, 0, isSel ? 13 + cam.zoom * 4 : 10, 0, TWO_PI); ctx.stroke();
        ctx.restore();
      }
      ctx.restore();

      if ((isSel && cam.overview < 0.65) || isHov) {
        const lbl = cam.zoom > 0.45 && stInfo.total ? `${hObj.short} (${stInfo.done}/${stInfo.total})` : hObj.star;
        const putBelow = (cam.zoom > 0.35 && isActStar && cell.goals.length > 0 && (sx < 230 || sx > rightSafe - 230)) || sy >= cy;
        const ly = putBelow ? sy + (18 + cam.zoom * 6) : sy - (16 + cam.zoom * 6);
        drawSkyLabel(ctx, lbl, sx, ly, { active: isActStar || isHov });
      }
      hits.push({ kind: 'star', stat: st.key, horizon: hObj.id, x: sx, y: sy, r: isSel ? 18 : 13, color: st.color, priority: 3 });
    });

    if ((!isSel || cam.overview > 0.45) && cx > 34 && cx < rightSafe - 44) {
      drawSkyLabel(ctx, `${st.short} · Р${prog.level}`, cx, cy + sc * 1.12 + 12, { active: isSel });
    }
  }

  if (cam.bursts.length) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    for (const b of cam.bursts) {
      ctx.fillStyle = rgbaColor(b.color, b.life);
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r * b.life, 0, TWO_PI); ctx.fill();
    }
    ctx.restore();
  }
  return hits;
}

export function unmountSkyrimSky() {
  if (activeRaf) { cancelAnimationFrame(activeRaf); activeRaf = 0; }
  if (activeCleanup) { activeCleanup(); activeCleanup = null; }
}

export function mountSkyrimSky(canvas, stateCtx) {
  unmountSkyrimSky();
  if (!canvas || typeof canvas.getContext !== 'function') return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const selIdx = STAT_INDEX[stateCtx.selectedStat] ?? 1;
  const targetYaw = selIdx * (TWO_PI / 8);
  if (!cam.inited) { cam.yaw = targetYaw; cam.inited = true; }
  cam.targetYaw = targetYaw;
  cam.targetZoom = stateCtx.skyMode === 'zoom' ? 1 : 0;
  cam.targetOverview = stateCtx.skyMode === 'overview' ? 1 : 0;

  let hits = [], lastTs = performance.now();
  const updateTargets = () => {
    const w = canvas.clientWidth || 720;
    cam.targetFocusRatio = (!stateCtx.inspectorCollapsed && w >= 920) ? 0.35 : 0.5;
  };

  const stepPhysics = (dt) => {
    cam.time += dt;
    updateTargets();
    const ease = Math.min(1, dt * 6.5);
    if (!cam.dragging) cam.yaw += wrapAngle(cam.targetYaw - cam.yaw) * ease;
    cam.pitch += (cam.targetPitch - cam.pitch) * Math.min(1, dt * 5);
    cam.zoom += (cam.targetZoom - cam.zoom) * ease;
    cam.overview += (cam.targetOverview - cam.overview) * ease;
    cam.focusRatio += (cam.targetFocusRatio - cam.focusRatio) * ease;
    for (let i = cam.bursts.length - 1; i >= 0; i--) {
      const b = cam.bursts[i];
      b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= 0.96; b.vy *= 0.96; b.life -= dt * 1.45;
      if (b.life <= 0) cam.bursts.splice(i, 1);
    }
    if (Math.random() < dt * 0.16 && cam.meteors.length < 2) {
      const w = canvas.clientWidth || 720, h = canvas.clientHeight || 540;
      cam.meteors.push({ x: Math.random() * w * 0.8 + w * 0.1, y: Math.random() * h * 0.35, vx: 260 + Math.random() * 180, vy: 110 + Math.random() * 90, life: 1 });
    }
    for (let i = cam.meteors.length - 1; i >= 0; i--) {
      const m = cam.meteors[i];
      m.x += m.vx * dt; m.y += m.vy * dt; m.life -= dt * 1.35;
      if (m.life <= 0) cam.meteors.splice(i, 1);
    }
  };

  const pickHit = (x, y) => {
    let best = null;
    for (const h of hits) {
      const d = Math.hypot(h.x - x, h.y - y);
      if (d <= h.r && (!best || h.priority > best.priority || (h.priority === best.priority && d < best.dist))) best = { ...h, dist: d };
    }
    return best;
  };
  const toLocal = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top, r]; };

  const onDown = (e) => {
    if (e.button !== 0) return;
    cam.dragging = true; cam.dragMoved = false; cam.dragStartX = e.clientX; cam.dragBaseYaw = cam.yaw;
    canvas.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e) => {
    const [x, y, rect] = toLocal(e);
    if (rect.height > 0 && stateCtx.fx3d !== false) cam.targetPitch = ((y / rect.height) - 0.5) * 0.34;
    if (cam.dragging) {
      const dx = e.clientX - cam.dragStartX;
      if (Math.abs(dx) > 6) cam.dragMoved = true;
      if (cam.dragMoved && cam.overview < 0.5) cam.yaw = cam.dragBaseYaw - (dx / Math.max(260, rect.width)) * 1.75;
      return;
    }
    cam.hovered = pickHit(x, y);
    canvas.style.cursor = cam.hovered ? 'pointer' : 'grab';
  };
  const onUp = (e) => {
    if (!cam.dragging) return;
    cam.dragging = false;
    if (cam.dragMoved) {
      if (cam.overview < 0.5) {
        const nextKey = KOVCHEG_STATS[((Math.round(cam.yaw / (TWO_PI / 8)) % 8) + 8) % 8]?.key;
        if (nextKey && nextKey !== stateCtx.selectedStat) { playCelestialChime('glide', stateCtx.soundEnabled); stateCtx.onSelectSphere(nextKey); }
      }
      return;
    }
    const [x, y] = toLocal(e);
    const hit = pickHit(x, y);
    if (!hit) return;
    if (hit.kind === 'goal') {
      spawnSupernovaBurst(hit.x, hit.y, hit.color || '#34d399');
      stateCtx.onToggleGoal(hit.stat, hit.horizon, hit.goalId);
    } else if (hit.kind === 'star') {
      spawnSupernovaBurst(hit.x, hit.y, hit.color || '#fde047');
      playCelestialChime('star', stateCtx.soundEnabled);
      stateCtx.onSelectStar(hit.stat, hit.horizon);
    } else if (hit.kind === 'sphere') {
      if (hit.stat === stateCtx.selectedStat && stateCtx.skyMode === 'overview') {
        playCelestialChime('glide', stateCtx.soundEnabled); stateCtx.onSetSkyMode('panorama');
      } else if (hit.stat !== stateCtx.selectedStat) {
        playCelestialChime('glide', stateCtx.soundEnabled);
        stateCtx.onSelectSphere(hit.stat, stateCtx.skyMode === 'overview' ? 'panorama' : undefined);
      }
    }
  };
  const onDblClick = (e) => {
    const [x, y] = toLocal(e);
    const hit = pickHit(x, y);
    if (hit?.kind === 'goal') return;
    playCelestialChime('zoom', stateCtx.soundEnabled);
    if (stateCtx.skyMode === 'zoom') stateCtx.onSetSkyMode('panorama');
    else stateCtx.onZoomSphere(hit?.stat || stateCtx.selectedStat);
  };
  const onWheel = (e) => {
    if (Math.abs(e.deltaY) < 8 && Math.abs(e.deltaX) < 8) return;
    e.preventDefault();
    const now = performance.now();
    if (now - cam.lastWheelAt < 260) return;
    cam.lastWheelAt = now;
    const dir = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) > 0 ? 1 : -1;
    const nextKey = KOVCHEG_STATS[((STAT_INDEX[stateCtx.selectedStat] ?? 0) + dir + 8) % 8].key;
    playCelestialChime('glide', stateCtx.soundEnabled);
    stateCtx.onSelectSphere(nextKey);
  };
  const onLeave = () => { cam.hovered = null; cam.targetPitch = 0; };

  const binds = [['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp], ['pointerleave', onLeave], ['dblclick', onDblClick]];
  binds.forEach(([ev, fn]) => canvas.addEventListener(ev, fn));
  canvas.addEventListener('wheel', onWheel, { passive: false });
  activeCleanup = () => {
    binds.forEach(([ev, fn]) => canvas.removeEventListener(ev, fn));
    canvas.removeEventListener('wheel', onWheel);
  };

  updateTargets();
  hits = renderSkyFrame(canvas, ctx, stateCtx);
  const loop = (ts) => {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    stepPhysics(dt);
    hits = renderSkyFrame(canvas, ctx, stateCtx);
    activeRaf = requestAnimationFrame(loop);
  };
  activeRaf = requestAnimationFrame(loop);
}
