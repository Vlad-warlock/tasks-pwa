// 3D-рушій зоряного неба у стилі Skyrim (60fps Canvas, 3D-політ до зірок, туманності, горизонт і bloom)
import { KOVCHEG_STATS, getStatProgress, normalizeRoadmap } from './kovcheg-store.js';
import {
  CONSTELLATIONS, getHorizonStarStatus, playCelestialChime,
  rgbaColor, createNebulaSprite, createFlareSprite,
  drawAuroraAndBg, drawMythicSilhouette, drawSkyrimHorizonMist, drawSkyLabel
} from './constellation-map.js';

const TWO_PI = Math.PI * 2;
const STAT_INDEX = Object.fromEntries(KOVCHEG_STATS.map((s, i) => [s.key, i]));
const wrapAngle = (a) => ((a + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;

const cam = {
  inited: false, yaw: 0, targetYaw: 0, pitch: 0, targetPitch: 0,
  zoom: 0, targetZoom: 0, overview: 0, targetOverview: 0,
  panX: 0, targetPanX: 0, panY: 0, targetPanY: 0,
  focusRatio: 0.5, targetFocusRatio: 0.5, time: 0,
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
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * TWO_PI + Math.random() * 0.25;
    const sp = 42 + Math.random() * 120;
    cam.bursts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, color, r: 1.5 + Math.random() * 2.3 });
  }
}

function getBaseArcScale(w, h) {
  return Math.min(w, h) * (w < 640 ? 0.25 : 0.275);
}

function computeConstellationLayout(idx, w, h, isSel) {
  const isMobile = w < 640;
  const focusX = w * cam.focusRatio;
  const baseCy = h * (isMobile ? 0.43 : 0.435) - cam.pitch * 32;
  const rel = wrapAngle(idx * (TWO_PI / 8) - cam.yaw);
  const spread = Math.min(w * 0.5, 510) * (1 + cam.zoom * 1.45);
  const arcX = focusX + Math.sin(rel) * spread + (isSel ? cam.panX : cam.panX * 0.55);
  const arcY = baseCy + (1 - Math.cos(rel)) * 102 + (isSel ? cam.panY : cam.panY * 0.55);
  const depthFactor = Math.max(0, (Math.cos(rel) + 0.35) / 1.35);
  const zoomBoost = isSel ? 1 + cam.zoom * 0.96 : 1 - cam.zoom * 0.25;
  const arcScale = getBaseArcScale(w, h) * (0.44 + depthFactor * 0.56) * zoomBoost;
  const arcAlpha = Math.max(0, Math.min(1, (Math.cos(rel) + 0.42) * 1.05)) * (1 - cam.zoom * Math.min(1, Math.abs(rel) * 2.8));

  const ovAng = -Math.PI / 2 + idx * (TWO_PI / 8);
  const ovX = focusX + Math.cos(ovAng) * Math.min(w * (cam.focusRatio < 0.45 ? 0.225 : 0.32), 240);
  const ovY = h * 0.405 + Math.sin(ovAng) * Math.min(h * 0.245, 148);
  const ovScale = Math.min(w, h) * (isMobile ? 0.075 : 0.086);
  const ov = cam.overview;
  return {
    cx: arcX * (1 - ov) + ovX * ov, cy: arcY * (1 - ov) + ovY * ov,
    sc: arcScale * (1 - ov) + ovScale * ov,
    alpha: Math.max(0.02, arcAlpha * (1 - ov) + 0.96 * ov), rel
  };
}

function projectStars3D(def, cx, cy, sc, rel) {
  const zPersp = 0.26 + cam.zoom * 0.56;
  const tiltX = Math.sin(rel * 0.9) * 0.28 - (cam.panX / Math.max(220, sc * 2)) * 0.16;
  const tiltY = cam.pitch * 0.52 - (cam.panY / Math.max(220, sc * 2)) * 0.16;
  return def.stars.map(([u, v, z]) => {
    const p = 1 + z * zPersp;
    return [cx + (u * p + z * tiltX) * sc, cy + (v * p + z * tiltY) * sc, p];
  });
}

function renderGoalSatellites(ctx, hits, { w, h, rightSafe, st, hObj, cell, sx, sy, alpha, isActStar, flare, goldFlare }) {
  const zAl = Math.min(1, (cam.zoom - 0.3) / 0.5) * alpha;
  const shown = cell.goals.slice(0, isActStar ? 8 : 3);
  const satR = (isActStar ? 90 : 40) * (0.72 + cam.zoom * 0.28);
  const startAng = shown.length <= 3 ? -Math.PI * 0.78 : -Math.PI * 0.92;
  const span = shown.length <= 3 ? Math.PI * 0.56 : Math.PI * 1.15;
  shown.forEach((g, gi) => {
    const ang = shown.length === 1 ? -Math.PI * 0.5 : startAng + (gi * span) / (shown.length - 1);
    const gx = Math.max(46, Math.min(rightSafe - 46, sx + Math.cos(ang) * satR));
    const gy = Math.max(66, Math.min(h - 118, sy + Math.sin(ang) * satR));
    const gCol = g.done ? '#34d399' : st.color;
    const gHov = cam.hovered?.kind === 'goal' && cam.hovered.goalId === g.id;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgbaColor(gCol, zAl * (isActStar ? 0.68 : 0.25));
    ctx.lineWidth = isActStar ? 1.2 : 0.8;
    ctx.setLineDash(g.done ? [] : [3, 4]);
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(gx, gy); ctx.stroke();
    ctx.setLineDash([]);
    const fs = gHov ? 38 : g.done ? 32 : 26;
    ctx.globalAlpha = zAl;
    ctx.drawImage(g.done ? goldFlare : flare, gx - fs / 2, gy - fs / 2, fs, fs);
    ctx.restore();
    if (isActStar && zAl > 0.5) {
      const shortG = g.text.length > 26 ? `${g.text.slice(0, 24)}…` : g.text;
      const align = gx < sx - 16 ? 'right' : gx > sx + 16 ? 'left' : 'center';
      const tx = gx + (align === 'left' ? 14 : align === 'right' ? -14 : 0);
      const ty = gy + (align === 'center' ? (gy <= sy ? -16 : 16) : 0);
      drawSkyLabel(ctx, shortG, tx, ty, { active: gHov, done: g.done, align });
    }
    hits.push({ kind: 'goal', stat: st.key, horizon: hObj.id, goalId: g.id, x: gx, y: gy, r: 16, color: gCol, priority: 4 });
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
  drawAuroraAndBg(ctx, w, h, activeDef, cam);

  const hits = [];
  const order = KOVCHEG_STATS.map((st, idx) => ({ st, idx, isSel: st.key === selectedStat }))
    .map((item) => ({ ...item, lay: computeConstellationLayout(item.idx, w, h, item.isSel) }))
    .sort((a, b) => (a.isSel ? 1 : b.isSel ? -1 : a.lay.alpha - b.lay.alpha));

  for (const { st, idx, isSel, lay } of order) {
    if (lay.alpha < 0.05) continue;
    const def = CONSTELLATIONS[st.key] || CONSTELLATIONS.body;
    const prog = getStatProgress(kov?.stats?.[st.key]?.xp || 0);
    const sphereRm = rm[st.key] || {};
    const { cx, cy, sc, alpha } = lay;

    // Volumetric dual-layer drifting Skyrim nebula (different parallax depths when flying in)
    const neb = getNebula(def.nebula[0], def.nebula[1]);
    const nebSize = sc * (2.65 + Math.min(0.65, (prog.level - 1) * 0.14) + (isSel ? 0.32 : 0));
    const nebOp = alpha * Math.min(0.95, 0.34 + (prog.level - 1) * 0.1 + (isSel ? 0.34 : 0));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let l = 0; l < 2; l++) {
      ctx.save();
      ctx.translate(cx - (l === 1 ? cam.panX * 0.22 : 0), cy - (l === 1 ? cam.panY * 0.22 : 0));
      ctx.rotate(cam.time * (l === 0 ? 0.032 : -0.022) + idx + l * 1.4);
      ctx.globalAlpha = nebOp * (l === 0 ? 0.74 : 0.48);
      const sz = nebSize * (l === 0 ? 1 : 0.78);
      ctx.drawImage(neb, -sz / 2, -sz / 2, sz, sz);
      ctx.restore();
    }
    ctx.restore();

    const silOp = alpha * (isSel ? 0.24 + cam.zoom * 0.12 + Math.min(0.14, prog.level * 0.03) : 0.12) * (1 - cam.overview * 0.55);
    drawMythicSilhouette(ctx, def, cx, cy, sc * 0.96, def.nebula[0], silOp);

    const pts = projectStars3D(def, cx, cy, sc, lay.rel);
    const starMeta = pts.map((_, sIdx) => {
      const hObj = horizons[sIdx] || null;
      const cell = hObj ? (sphereRm[hObj.id] || { vision: '', goals: [] }) : null;
      return { hObj, cell, info: cell ? getHorizonStarStatus(cell) : null };
    });

    // Living Skyrim perk progression edges: lit streams for filled/done horizons, misty dashed for unexplored
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const isHovSphere = cam.hovered?.stat === st.key;
    for (const [a, b] of def.edges) {
      const [x1, y1] = pts[a], [x2, y2] = pts[b];
      const stA = starMeta[a]?.info, stB = starMeta[b]?.info;
      const bothDone = Boolean(stA?.completed && stB?.completed);
      const bothLit = Boolean(stA?.filled && stB?.filled);
      const oneLit = Boolean(stA?.filled || stB?.filled);
      const edgeVis = isSel ? (0.42 + cam.zoom * 0.52 + (isHovSphere ? 0.18 : 0)) : (0.24 + cam.overview * 0.35 + (isHovSphere ? 0.25 : 0));

      if (bothLit || bothDone) {
        ctx.setLineDash([]);
        ctx.strokeStyle = rgbaColor(bothDone ? '#fde047' : st.color, alpha * edgeVis * 0.52);
        ctx.lineWidth = isSel ? 5.2 : 2.6;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.strokeStyle = rgbaColor(bothDone ? '#fef9c3' : '#ffffff', alpha * edgeVis * 0.88);
        ctx.lineWidth = isSel ? 1.5 : 1.0;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        const p = (cam.time * 0.42 + (a * 0.19 + b * 0.13)) % 1;
        ctx.fillStyle = rgbaColor(bothDone ? '#fef08a' : '#ffffff', alpha * 0.95);
        ctx.beginPath(); ctx.arc(x1 + (x2 - x1) * p, y1 + (y2 - y1) * p, isSel ? 2.4 : 1.6, 0, TWO_PI); ctx.fill();
      } else if (oneLit) {
        ctx.setLineDash([]);
        ctx.strokeStyle = rgbaColor(st.color, alpha * edgeVis * 0.36);
        ctx.lineWidth = isSel ? 3.2 : 1.8;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.strokeStyle = rgbaColor('#e2e8f0', alpha * edgeVis * 0.55);
        ctx.lineWidth = isSel ? 1.05 : 0.75;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      } else {
        ctx.setLineDash([4, 5]);
        ctx.strokeStyle = rgbaColor(st.color, alpha * edgeVis * 0.36);
        ctx.lineWidth = isSel ? 1.15 : 0.8;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.restore();

    hits.push({ kind: 'sphere', stat: st.key, x: cx, y: cy, r: Math.max(46, sc * 0.98), priority: 1 });

    const flare = getFlare(st.color), goldFlare = getFlare('#fde047');
    pts.forEach(([sx, sy, persp], sIdx) => {
      const { hObj, cell, info: stInfo } = starMeta[sIdx];
      if (!hObj) {
        const ms = (isSel ? 18 : 11) * persp;
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha * (isSel ? 0.68 : 0.36);
        ctx.drawImage(flare, sx - ms / 2, sy - ms / 2, ms, ms);
        ctx.restore();
        return;
      }
      const isActStar = isSel && hObj.id === selectedHorizon;
      const isHov = cam.hovered?.kind === 'star' && cam.hovered.stat === st.key && cam.hovered.horizon === hObj.id;

      if (isSel && cam.zoom > 0.3 && cell.goals.length && (isActStar || cam.zoom > 0.65)) {
        renderGoalSatellites(ctx, hits, { w, h, rightSafe, st, hObj, cell, sx, sy, alpha, isActStar, flare, goldFlare });
      }

      const pulse = 0.88 + 0.12 * Math.sin(cam.time * 2.6 + sIdx * 1.1);
      const focusBoost = isActStar && cam.zoom > 0.3 ? 1.24 : 1;
      const baseSpr = (stInfo.completed ? 68 : stInfo.filled ? 54 : isActStar ? 46 : 28)
        * (isSel ? 1 + cam.zoom * 0.22 : 0.72) * focusBoost * (isHov ? 1.22 : 1) * pulse * persp * (1 - cam.overview * 0.32);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * (stInfo.filled || stInfo.completed || isActStar || isHov ? 0.96 : 0.5);
      ctx.drawImage(stInfo.completed ? goldFlare : flare, sx - baseSpr / 2, sy - baseSpr / 2, baseSpr, baseSpr);
      if (stInfo.completed) {
        ctx.save(); ctx.translate(sx, sy); ctx.rotate(cam.time * 0.55);
        ctx.strokeStyle = rgbaColor('#fef08a', alpha * 0.78); ctx.lineWidth = 1.15;
        const rr = baseSpr * 0.34;
        ctx.beginPath(); ctx.moveTo(-rr, 0); ctx.lineTo(rr, 0); ctx.moveTo(0, -rr); ctx.lineTo(0, rr); ctx.stroke();
        ctx.restore();
      }
      if (isActStar || isHov) {
        ctx.save(); ctx.translate(sx, sy); ctx.rotate(cam.time * 0.75);
        ctx.strokeStyle = rgbaColor(isActStar ? '#fef08a' : '#ffffff', alpha * 0.88);
        ctx.lineWidth = 1.3; ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.arc(0, 0, isSel ? 14 + cam.zoom * 7 : 10, 0, TWO_PI); ctx.stroke();
        ctx.restore();
      }
      ctx.restore();

      if ((isSel && cam.overview < 0.65) || isHov) {
        const lbl = cam.zoom > 0.45 && stInfo.total ? `${hObj.label} (${stInfo.done}/${stInfo.total})` : (cam.zoom > 0.45 ? hObj.label : hObj.star);
        const putBelow = (cam.zoom > 0.35 && isActStar && cell.goals.length > 0) || sy >= cy;
        const ly = putBelow ? sy + (18 + cam.zoom * 10) : sy - (16 + cam.zoom * 8);
        if (sx > 28 && sx < rightSafe - 28 && ly > 44 && ly < h - 98) {
          drawSkyLabel(ctx, lbl, sx, ly, { active: isActStar || isHov });
        }
      }
      hits.push({ kind: 'star', stat: st.key, horizon: hObj.id, x: sx, y: sy, r: isSel ? 20 : 14, color: st.color, priority: 3 });
    });

    if ((!isSel || cam.overview > 0.45) && cx > 80 && cx < rightSafe - 80 && cy + sc * 1.12 < h - 88) {
      drawSkyLabel(ctx, `${st.short} · Р${prog.level}`, cx, cy + sc * 1.12 + 12, { active: isSel });
    }
  }

  drawSkyrimHorizonMist(ctx, w, h, cam.yaw, cam.zoom, cam.overview, activeDef.nebula[0], cam.time);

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
    const w = canvas.clientWidth || 720, h = canvas.clientHeight || 540;
    cam.targetFocusRatio = (!stateCtx.inspectorCollapsed && w >= 920) ? 0.34 : 0.5;
    if (stateCtx.skyMode === 'zoom') {
      const def = CONSTELLATIONS[stateCtx.selectedStat] || CONSTELLATIONS.finance;
      const hIdx = Math.max(0, stateCtx.horizons.findIndex((x) => x.id === stateCtx.selectedHorizon));
      const star = def.stars[hIdx] || def.stars[0];
      const zoomSc = getBaseArcScale(w, h) * 1.96;
      cam.targetPanX = -star[0] * zoomSc * 0.72;
      cam.targetPanY = -star[1] * zoomSc * 0.64;
    } else {
      cam.targetPanX = 0;
      cam.targetPanY = 0;
    }
  };

  const stepPhysics = (dt) => {
    cam.time += dt;
    updateTargets();
    const ease = Math.min(1, dt * 5.8);
    if (!cam.dragging) cam.yaw += wrapAngle(cam.targetYaw - cam.yaw) * ease;
    cam.pitch += (cam.targetPitch - cam.pitch) * Math.min(1, dt * 5);
    cam.zoom += (cam.targetZoom - cam.zoom) * ease;
    cam.overview += (cam.targetOverview - cam.overview) * ease;
    cam.panX += (cam.targetPanX - cam.panX) * ease;
    cam.panY += (cam.targetPanY - cam.panY) * ease;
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
    if (rect.height > 0 && stateCtx.fx3d !== false) cam.targetPitch = ((y / rect.height) - 0.5) * 0.32;
    if (cam.dragging) {
      const dx = e.clientX - cam.dragStartX;
      if (Math.abs(dx) > 6) cam.dragMoved = true;
      if (cam.dragMoved && cam.overview < 0.5 && cam.zoom < 0.5) cam.yaw = cam.dragBaseYaw - (dx / Math.max(260, rect.width)) * 1.75;
      return;
    }
    cam.hovered = pickHit(x, y);
    canvas.style.cursor = cam.hovered ? 'pointer' : 'grab';
  };
  const onUp = (e) => {
    if (!cam.dragging) return;
    cam.dragging = false;
    if (cam.dragMoved) {
      if (cam.overview < 0.5 && cam.zoom < 0.5) {
        const nextKey = KOVCHEG_STATS[((Math.round(cam.yaw / (TWO_PI / 8)) % 8) + 8) % 8]?.key;
        if (nextKey && nextKey !== stateCtx.selectedStat) { playCelestialChime('glide', stateCtx.soundEnabled); stateCtx.onSelectSphere(nextKey); }
      } else if (cam.zoom >= 0.5 && stateCtx.onStepHorizon && Math.abs(e.clientX - cam.dragStartX) > 36) {
        playCelestialChime('star', stateCtx.soundEnabled);
        stateCtx.onStepHorizon(e.clientX - cam.dragStartX > 0 ? -1 : 1);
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
      if (hit.stat === stateCtx.selectedStat && stateCtx.skyMode !== 'zoom') {
        playCelestialChime('zoom', stateCtx.soundEnabled); stateCtx.onZoomSphere(hit.stat);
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
    if (now - cam.lastWheelAt < 240) return;
    cam.lastWheelAt = now;
    const dir = (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) > 0 ? 1 : -1;
    if (stateCtx.skyMode === 'zoom' && stateCtx.onStepHorizon) {
      playCelestialChime('star', stateCtx.soundEnabled);
      stateCtx.onStepHorizon(dir);
    } else {
      const nextKey = KOVCHEG_STATS[((STAT_INDEX[stateCtx.selectedStat] ?? 0) + dir + 8) % 8].key;
      playCelestialChime('glide', stateCtx.soundEnabled);
      stateCtx.onSelectSphere(nextKey);
    }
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
