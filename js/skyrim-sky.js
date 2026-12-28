// 3D-рушій зоряного неба Skyrim: кінематографічна камера, safe-area лейаут, мікро-дрейф вузлів і події зірок
import { KOVCHEG_STATS, STAT_MAP, getStatProgress, normalizeRoadmap } from './kovcheg-store.js';
import { CONSTELLATIONS, getHorizonStarStatus, playCelestialChime, rgbaColor } from './constellation-map.js';
import { createOrganicNebulaSprite, drawSkyBackdrop, drawSkyrimHorizon } from './sky-backdrop.js';
import {
  getStarSprites, drawMythicSilhouette, drawConstellationEdges,
  drawAstrolabeRing, drawCompletedOrbiters, drawStarEvents, drawSkyLabel, renderGoalSatellites
} from './sky-constellation-fx.js';
import { mountSkyWebGL, unmountSkyWebGL, triggerWebGLStarEvent, resetSkyWebGLCamera } from './sky-webgl.js';
import { createSkyOverlayController } from './sky-tree-ui.js';

const TWO_PI = Math.PI * 2;
const STAT_INDEX = Object.fromEntries(KOVCHEG_STATS.map((s, i) => [s.key, i]));
const wrapAngle = (a) => ((a + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;
const smoothstep = (x) => { const c = Math.max(0, Math.min(1, x)); return c * c * (3 - 2 * c); };

const cam = {
  inited: false, yaw: 0, targetYaw: 0, pitch: 0, targetPitch: 0,
  cursorX: 0, targetCursorX: 0, cursorY: 0, targetCursorY: 0,
  zoomLevel: 0, targetZoomLevel: 0, zoom: 0, overview: 0,
  panX: 0, targetPanX: 0, panY: 0, targetPanY: 0,
  userPanX: 0, targetUserPanX: 0, userPanY: 0, targetUserPanY: 0,
  focusRatio: 0.5, targetFocusRatio: 0.5, time: 0,
  dragging: false, dragStartX: 0, dragStartY: 0, dragMoved: false,
  hovered: null, hoverAmt: 0, heldKeys: new Set(), lastFocusSig: '',
  silGlow: new Float32Array(8).fill(0.08),
  bursts: [], meteors: [], shockwaves: [], sparks: [], pendingEvents: [],
  starLayers: null, nebulaCache: new Map()
};

let activeRaf = 0;
let activeCleanup = null;
let activeOverlay = null;

function getNebula(c1, c2) {
  const key = `${c1}_${c2}`;
  if (!cam.nebulaCache.has(key)) cam.nebulaCache.set(key, createOrganicNebulaSprite(c1, c2));
  return cam.nebulaCache.get(key);
}

export function spawnSupernovaBurst(x, y, color) {
  cam.shockwaves.push({ x, y, color, life: 1, maxR: 48 });
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * TWO_PI + Math.random() * 0.25;
    const sp = 36 + Math.random() * 98;
    cam.bursts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life: 1, color, r: 1.4 + Math.random() * 2.0 });
  }
}

export function resetSkyCameraView() {
  resetSkyWebGLCamera();
  cam.targetZoomLevel = 0;
  cam.targetUserPanX = 0;
  cam.targetUserPanY = 0;
}

export function triggerStarEvent({ stat, horizon = '', kind = 'goal-add' } = {}) {
  if (!stat || !STAT_MAP[stat]) return;
  triggerWebGLStarEvent({ stat, horizon, kind });
  cam.pendingEvents.push({ stat, horizon, kind });
  if (cam.pendingEvents.length > 8) cam.pendingEvents.shift();
}

export function computeSafeSkyMetrics(w, h, safeBottomPx = 0) {
  const isMobile = w < 640;
  const safeTop = isMobile ? 48 : 54;
  const safeBottom = safeBottomPx > 0 ? safeBottomPx : (isMobile ? 108 : 154);
  const usableH = Math.max(160, h - safeTop - safeBottom);
  const baseCy = safeTop + usableH * 0.49;
  const maxSafeScale = Math.max(44, (usableH * 0.44) / 1.04);
  const baseArcScale = Math.min(Math.min(w, h) * (isMobile ? 0.245 : 0.265), maxSafeScale);
  return { isMobile, safeTop, safeBottom, usableH, baseCy, baseArcScale };
}

function measureSafeBottom(canvas, w) {
  const hud = canvas?.parentElement?.querySelector?.('.sky-hud-bottom');
  if (hud && hud.offsetHeight > 20) return hud.offsetHeight + 24;
  return w < 640 ? 108 : 154;
}

function computeConstellationLayout(idx, w, h, isSel, metrics) {
  const { isMobile, safeTop, usableH, baseCy, baseArcScale } = metrics;
  const zS = smoothstep(cam.zoom);
  const ovS = smoothstep(cam.overview);
  const focusX = w * cam.focusRatio;
  const cyShift = baseCy - cam.pitch * 26 - cam.cursorY * 8;
  const rel = wrapAngle(idx * (TWO_PI / 8) - cam.yaw);
  const spread = Math.min(w * 0.5, 510) * (1 + zS * 1.48);
  const arcX = focusX + Math.sin(rel) * spread + (isSel ? cam.panX : cam.panX * 0.5) + cam.userPanX - cam.cursorX * (isSel ? 12 : 6);
  const arcY = cyShift + (1 - Math.cos(rel)) * 92 + (isSel ? cam.panY : cam.panY * 0.5) + cam.userPanY;
  const depthFactor = Math.max(0, (Math.cos(rel) + 0.35) / 1.35);
  // Neighboring spheres recede in depth (scale + opacity) when focusing on one constellation
  const zoomBoost = isSel ? 1 + zS * 0.88 : Math.max(0.55, 1 - zS * 0.36);
  const arcScale = baseArcScale * (0.44 + depthFactor * 0.56) * zoomBoost;
  const focusDim = isSel ? 1 : Math.max(0.14, 1 - zS * 0.88) * (0.68 + depthFactor * 0.32);
  const arcAlpha = Math.max(0, Math.min(1, (Math.cos(rel) + 0.42) * 1.05)) * focusDim;

  const ovAng = -Math.PI / 2 + idx * (TWO_PI / 8);
  const ovRx = Math.min(w * (cam.focusRatio < 0.45 ? 0.22 : 0.31), 240);
  const ovRy = Math.min(usableH * 0.33, 138);
  const ovX = focusX + Math.cos(ovAng) * ovRx + cam.userPanX;
  const ovY = safeTop + usableH * 0.48 + Math.sin(ovAng) * ovRy + cam.userPanY;
  const ovScale = Math.min(w, usableH) * (isMobile ? 0.082 : 0.095);
  return {
    cx: arcX * (1 - ovS) + ovX * ovS,
    cy: arcY * (1 - ovS) + ovY * ovS,
    sc: arcScale * (1 - ovS) + ovScale * ovS,
    alpha: Math.max(0.02, arcAlpha * (1 - ovS) + 0.96 * ovS),
    rel
  };
}

function projectStars3D(def, cx, cy, sc, rel, idx, isSel, eco) {
  const zS = smoothstep(cam.zoom);
  const ovS = smoothstep(cam.overview);
  const zPersp = 0.24 + zS * 0.52;
  const tiltX = Math.sin(rel * 0.9) * 0.26 - (cam.panX / Math.max(220, sc * 2)) * 0.14;
  const tiltY = cam.pitch * 0.48 - (cam.panY / Math.max(220, sc * 2)) * 0.14;
  const driftAmp = eco ? 0 : (isSel ? 1.8 : 1.15) * (1 - ovS * 0.45);
  const t = cam.time;
  return def.stars.map(([u, v, z], sIdx) => {
    const p = 1 + z * zPersp;
    const dx = driftAmp ? Math.sin(t * (0.68 + (sIdx % 3) * 0.14) + idx * 1.7 + sIdx * 2.3) * driftAmp : 0;
    const dy = driftAmp ? Math.cos(t * (0.62 + (sIdx % 4) * 0.12) + idx * 2.1 + sIdx * 1.9) * driftAmp : 0;
    return [cx + (u * p + z * tiltX) * sc + dx, cy + (v * p + z * tiltY) * sc + dy, p];
  });
}

function flushPendingEvents(statKey, def, horizons, pts, cx, cy, color) {
  if (!cam.pendingEvents.length) return;
  for (let i = cam.pendingEvents.length - 1; i >= 0; i--) {
    const ev = cam.pendingEvents[i];
    if (ev.stat !== statKey) continue;
    cam.pendingEvents.splice(i, 1);
    const hIdx = ev.horizon ? Math.max(0, horizons.findIndex((h) => h.id === ev.horizon)) : 0;
    const [sx, sy] = pts[hIdx] || [cx, cy];
    const col = ev.kind === 'supernova' ? '#fde047' : color;
    cam.shockwaves.push({ x: sx, y: sy, color: col, life: 1, maxR: ev.kind === 'supernova' ? 64 : 44 });
    let bestNb = null, bestD = Math.hypot(sx - cx, sy - cy);
    for (const [a, b] of def.edges) {
      const nb = a === hIdx ? b : b === hIdx ? a : -1;
      const d = nb >= 0 && pts[nb] ? Math.hypot(pts[nb][0] - cx, pts[nb][1] - cy) : bestD;
      if (d < bestD) { bestD = d; bestNb = pts[nb]; }
    }
    cam.sparks.push(bestNb
      ? { x1: sx, y1: sy, x2: bestNb[0], y2: bestNb[1], color: col, progress: 0, speed: 3.1, next: [cx, cy] }
      : { x1: sx, y1: sy, x2: cx, y2: cy, color: col, progress: 0, speed: 2.3 });
    if (ev.kind === 'supernova' || ev.kind === 'goal-done') spawnSupernovaBurst(sx, sy, col);
  }
}

function renderSkyFrame(canvas, ctx, stateCtx, eco) {
  const { kov, horizons, selectedStat, selectedHorizon } = stateCtx;
  const dpr = Math.min(eco ? 1.5 : 2, window.devicePixelRatio || 1);
  const w = canvas.clientWidth || 720, h = canvas.clientHeight || 540;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const safeBottomPx = measureSafeBottom(canvas, w);
  const metrics = computeSafeSkyMetrics(w, h, safeBottomPx);
  const rightSafe = (!stateCtx.inspectorCollapsed && w >= 920) ? w - 412 : w;
  const activeDef = CONSTELLATIONS[selectedStat] || CONSTELLATIONS.finance;
  const rm = normalizeRoadmap(kov?.roadmap);
  drawSkyBackdrop(ctx, w, h, activeDef, cam, eco);

  const hits = [];
  const order = KOVCHEG_STATS.map((st, idx) => ({ st, idx, isSel: st.key === selectedStat }))
    .map((item) => ({ ...item, lay: computeConstellationLayout(item.idx, w, h, item.isSel, metrics) }))
    .sort((a, b) => (a.isSel ? 1 : b.isSel ? -1 : a.lay.alpha - b.lay.alpha));

  const ovS = smoothstep(cam.overview);
  for (const { st, idx, isSel, lay } of order) {
    if (lay.alpha < 0.04) continue;
    const def = CONSTELLATIONS[st.key] || CONSTELLATIONS.body;
    const prog = getStatProgress(kov?.stats?.[st.key]?.xp || 0);
    const sphereRm = rm[st.key] || {};
    const { cx, cy, sc, alpha } = lay;
    const isHovSphere = cam.hovered?.stat === st.key;

    // Multi-layered organic nebula with darker high-contrast core
    const neb = getNebula(def.nebula[0], def.nebula[1]);
    const nebSize = sc * (2.85 + Math.min(0.55, (prog.level - 1) * 0.12) + (isSel ? 0.25 : 0));
    const nebOp = alpha * Math.min(0.88, 0.34 + (prog.level - 1) * 0.08 + (isSel ? 0.28 : 0));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let l = 0; l < 2; l++) {
      ctx.save();
      ctx.translate(cx - (l === 1 ? cam.panX * 0.18 + cam.cursorX * 6 : 0), cy - (l === 1 ? cam.panY * 0.18 + cam.cursorY * 6 : 0));
      ctx.rotate(cam.time * (l === 0 ? 0.024 : -0.018) + idx + l * 1.5);
      ctx.globalAlpha = nebOp * (l === 0 ? 0.78 : 0.44);
      const sz = nebSize * (l === 0 ? 1.04 : 0.8);
      ctx.drawImage(neb, -sz / 2, -sz / 2, sz, sz);
      ctx.restore();
    }
    ctx.restore();

    // Subtle mystic silhouette (5-10% base, smoothly brightening on hover/focus)
    const silOp = alpha * cam.silGlow[idx] * (1 - ovS * 0.35);
    drawMythicSilhouette(ctx, def, cx, cy, sc * 0.96, def.nebula[0], silOp);

    const pts = projectStars3D(def, cx, cy, sc, lay.rel, idx, isSel, eco);
    flushPendingEvents(st.key, def, horizons, pts, cx, cy, st.color);

    const starMeta = pts.map((_, sIdx) => {
      const hObj = horizons[sIdx] || null;
      const cell = hObj ? (sphereRm[hObj.id] || { vision: '', goals: [] }) : null;
      return { hObj, cell, info: cell ? getHorizonStarStatus(cell) : null };
    });
    const hoveredStarIdx = (cam.hovered?.kind === 'star' && cam.hovered.stat === st.key)
      ? horizons.findIndex((h) => h.id === cam.hovered.horizon) : -1;

    drawConstellationEdges(ctx, {
      def, pts, starMeta, color: st.color, alpha, isSel, hoveredStarIdx, time: cam.time, overview: ovS
    });
    hits.push({ kind: 'sphere', stat: st.key, x: cx, y: cy, r: Math.max(46, sc * 0.98), priority: 1 });

    const sprites = getStarSprites(st.color);
    pts.forEach(([sx, sy, persp], sIdx) => {
      const { hObj, cell, info: stInfo } = starMeta[sIdx];
      if (!hObj) {
        // Decorative constellation figure star (subdued dim point, never competes with horizon states)
        const ms = (isSel ? 13 : 9) * persp;
        ctx.save(); ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = alpha * (isSel ? 0.42 : 0.24);
        ctx.drawImage(sprites.empty, sx - ms / 2, sy - ms / 2, ms, ms);
        ctx.restore();
        return;
      }
      const isActStar = isSel && hObj.id === selectedHorizon;
      const isHov = hoveredStarIdx === sIdx;

      if (isSel && cam.zoom > 0.3 && cell.goals.length && (isActStar || cam.zoom > 0.65)) {
        renderGoalSatellites(ctx, hits, {
          h, rightSafe, safeTop: metrics.safeTop, safeBottom: metrics.safeBottom,
          st, hObj, cell, sx, sy, alpha, isActStar, sprites, zoom: cam.zoom, hovered: cam.hovered
        });
      }

      // 4 distinct visual states: empty | planned | completed | active (astrolabe ring)
      const pulse = 0.92 + 0.08 * Math.sin(cam.time * 2.2 + sIdx * 1.15);
      const hovScale = isHov ? (1 + 0.24 * cam.hoverAmt) : 1;
      const focusBoost = isActStar && cam.zoom > 0.3 ? 1.2 : 1;
      const spr = stInfo.completed ? sprites.completed : stInfo.filled ? sprites.planned : sprites.empty;
      const rawSize = stInfo.completed ? 74 : stInfo.filled ? 54 : 22;
      const drawSize = rawSize * (isSel ? 1 + cam.zoom * 0.2 : 0.72) * focusBoost * hovScale * pulse * persp * (1 - ovS * 0.28);

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = alpha * (stInfo.completed ? 1 : stInfo.filled ? 0.94 : (isActStar || isHov ? 0.78 : 0.56));
      ctx.drawImage(spr, sx - drawSize / 2, sy - drawSize / 2, drawSize, drawSize);
      ctx.restore();

      if (stInfo.completed && !eco) {
        drawCompletedOrbiters(ctx, sx, sy, (isSel ? 18 : 11) * (1 + cam.zoom * 0.25), st.color, alpha, cam.time, sIdx + idx * 3);
      }
      if (isActStar || isHov) {
        const ringR = (isSel ? 15 + cam.zoom * 7 : 10) * (isHov ? 1.08 : 1);
        drawAstrolabeRing(ctx, sx, sy, ringR, st.color, alpha, cam.time, isActStar);
      }

      // In Overview mode: keep sky clean — reveal horizon labels only on sphere/star hover
      const showLabel = (ovS < 0.45 && isSel) || isHov || (ovS >= 0.45 && isHovSphere);
      if (showLabel) {
        const lbl = cam.zoom > 0.45 && stInfo.total
          ? `${hObj.label} (${stInfo.done}/${stInfo.total})`
          : (cam.zoom > 0.45 ? hObj.label : hObj.star);
        const putBelow = (cam.zoom > 0.35 && isActStar && cell.goals.length > 0) || sy >= cy;
        const ly = putBelow ? sy + (18 + cam.zoom * 9) : sy - (16 + cam.zoom * 8);
        if (sx > 28 && sx < rightSafe - 28 && ly > metrics.safeTop && ly < h - metrics.safeBottom + 6) {
          drawSkyLabel(ctx, lbl, sx, ly, { active: isActStar, hovered: isHov, done: stInfo.completed });
        }
      }
      hits.push({ kind: 'star', stat: st.key, horizon: hObj.id, x: sx, y: sy, r: isSel ? 21 : 14, color: st.color, priority: 3 });
    });

    const titleY = Math.min(h - metrics.safeBottom - 8, cy + sc * 1.12 + 12);
    if ((!isSel || ovS > 0.4) && cx > 64 && cx < rightSafe - 64 && titleY > metrics.safeTop + 14) {
      drawSkyLabel(ctx, `${st.short} · Р${prog.level}`, cx, titleY, { active: isSel, hovered: isHovSphere });
    }
  }

  drawSkyrimHorizon(ctx, w, h, cam, activeDef.nebula[0]);
  drawStarEvents(ctx, cam.shockwaves, cam.sparks);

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
  unmountSkyWebGL(); activeOverlay?.clear?.(); activeOverlay = null;
}

export function mountSkyrimSky(canvas, stateCtx) {
  unmountSkyrimSky();
  if (!canvas || typeof canvas.getContext !== 'function') return;
  const wantWebGL = stateCtx.fx3d !== false;
  const eco = stateCtx.fx3d === false || Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
  if (wantWebGL && canvas.parentElement) {
    const overlay = createSkyOverlayController(canvas.parentElement);
    if (mountSkyWebGL(canvas, { ...stateCtx, onOverlayFrame: (data) => overlay.update(data, stateCtx) })) { activeOverlay = overlay; return; }
    overlay.clear();
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const targetYaw = (STAT_INDEX[stateCtx.selectedStat] ?? 1) * (TWO_PI / 8);
  if (!cam.inited) { cam.yaw = targetYaw; cam.inited = true; }
  cam.targetYaw = targetYaw;
  const focusSig = `${stateCtx.selectedStat}|${stateCtx.selectedHorizon}`;
  const prevStat = cam.lastFocusSig.split('|')[0];
  if (focusSig !== cam.lastFocusSig) {
    cam.lastFocusSig = focusSig;
    cam.targetUserPanX = 0; cam.targetUserPanY = 0;
    if (prevStat && prevStat === stateCtx.selectedStat) cam.targetZoomLevel = Math.max(cam.targetZoomLevel, 0.72);
    else if (prevStat && prevStat !== stateCtx.selectedStat && cam.targetZoomLevel < -0.25) cam.targetZoomLevel = 0;
  }

  let hits = [], lastTs = performance.now(), paused = false;
  const updateTargets = () => {
    const w = canvas.clientWidth || 720, h = canvas.clientHeight || 540;
    const metrics = computeSafeSkyMetrics(w, h, measureSafeBottom(canvas, w));
    cam.targetFocusRatio = (!stateCtx.inspectorCollapsed && w >= 920) ? 0.34 : 0.5;
    if (cam.zoom > 0.05) {
      const def = CONSTELLATIONS[stateCtx.selectedStat] || CONSTELLATIONS.finance;
      const star = def.stars[Math.max(0, stateCtx.horizons.findIndex((x) => x.id === stateCtx.selectedHorizon))] || def.stars[0];
      const zoomSc = metrics.baseArcScale * 1.88;
      cam.targetPanX = -star[0] * zoomSc * 0.68 * cam.zoom;
      cam.targetPanY = -star[1] * zoomSc * 0.56 * cam.zoom;
    } else { cam.targetPanX = 0; cam.targetPanY = 0; }
  };

  const stepPhysics = (dt) => {
    cam.time += dt;
    if (cam.heldKeys.size) {
      const spd = 320 * dt;
      if (cam.heldKeys.has('KeyA')) cam.targetUserPanX = Math.min(360, cam.targetUserPanX + spd);
      if (cam.heldKeys.has('KeyD')) cam.targetUserPanX = Math.max(-360, cam.targetUserPanX - spd);
      if (cam.heldKeys.has('KeyW')) cam.targetUserPanY = Math.min(280, cam.targetUserPanY + spd);
      if (cam.heldKeys.has('KeyS')) cam.targetUserPanY = Math.max(-280, cam.targetUserPanY - spd);
      if (cam.heldKeys.has('Equal')) cam.targetZoomLevel = Math.min(1, cam.targetZoomLevel + 1.2 * dt);
      if (cam.heldKeys.has('Minus')) cam.targetZoomLevel = Math.max(-1, cam.targetZoomLevel - 1.2 * dt);
    }
    updateTargets();
    const camEase = 1 - Math.exp(-dt * 4.8), fastEase = 1 - Math.exp(-dt * 8.5);
    cam.yaw += wrapAngle(cam.targetYaw - cam.yaw) * camEase;
    cam.pitch += (cam.targetPitch - cam.pitch) * camEase;
    cam.cursorX += (cam.targetCursorX - cam.cursorX) * camEase; cam.cursorY += (cam.targetCursorY - cam.cursorY) * camEase;
    cam.zoomLevel += (cam.targetZoomLevel - cam.zoomLevel) * camEase;
    cam.zoom = smoothstep(Math.max(0, cam.zoomLevel));
    cam.overview = smoothstep(Math.max(0, -cam.zoomLevel));
    cam.panX += (cam.targetPanX - cam.panX) * camEase; cam.panY += (cam.targetPanY - cam.panY) * camEase;
    cam.userPanX += (cam.targetUserPanX - cam.userPanX) * fastEase; cam.userPanY += (cam.targetUserPanY - cam.userPanY) * fastEase;
    cam.focusRatio += (cam.targetFocusRatio - cam.focusRatio) * camEase;
    cam.hoverAmt += ((cam.hovered?.kind === 'star' ? 1 : 0) - cam.hoverAmt) * fastEase;
    for (let i = 0; i < 8; i++) {
      const key = KOVCHEG_STATS[i]?.key;
      cam.silGlow[i] += ((cam.hovered?.stat === key ? 0.21 : key === stateCtx.selectedStat ? 0.14 : 0.07) - cam.silGlow[i]) * fastEase;
    }
    for (let i = cam.shockwaves.length - 1; i >= 0; i--) if ((cam.shockwaves[i].life -= dt * 1.35) <= 0) cam.shockwaves.splice(i, 1);
    for (let i = cam.sparks.length - 1; i >= 0; i--) {
      const sp = cam.sparks[i];
      if ((sp.progress += dt * sp.speed) >= 1) {
        if (sp.next) cam.sparks.push({ x1: sp.x2, y1: sp.y2, x2: sp.next[0], y2: sp.next[1], color: sp.color, progress: 0, speed: 2.8 });
        else cam.shockwaves.push({ x: sp.x2, y: sp.y2, color: sp.color, life: 0.72, maxR: 30 });
        cam.sparks.splice(i, 1);
      }
    }
    for (let i = cam.bursts.length - 1; i >= 0; i--) {
      const b = cam.bursts[i];
      b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= 0.95; b.vy *= 0.95;
      if ((b.life -= dt * 1.5) <= 0) cam.bursts.splice(i, 1);
    }
    if (!eco && Math.random() < dt * 0.14 && cam.meteors.length < 2) {
      const w = canvas.clientWidth || 720, h = canvas.clientHeight || 540;
      cam.meteors.push({ x: Math.random() * w * 0.8 + w * 0.1, y: Math.random() * h * 0.34, vx: 250 + Math.random() * 170, vy: 105 + Math.random() * 85, life: 1 });
    }
    for (let i = cam.meteors.length - 1; i >= 0; i--) {
      const m = cam.meteors[i]; m.x += m.vx * dt; m.y += m.vy * dt;
      if ((m.life -= dt * 1.35) <= 0) cam.meteors.splice(i, 1);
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
    cam.dragging = true; cam.dragMoved = false; cam.dragStartX = e.clientX; cam.dragStartY = e.clientY;
    canvas.style.cursor = 'grabbing'; canvas.setPointerCapture?.(e.pointerId);
  };
  const onMove = (e) => {
    const [x, y, rect] = toLocal(e);
    if (rect.width > 0 && rect.height > 0 && !eco) {
      cam.targetCursorX = (x / rect.width - 0.5) * 2; cam.targetCursorY = (y / rect.height - 0.5) * 2;
      cam.targetPitch = ((y / rect.height) - 0.5) * 0.28;
    }
    if (cam.dragging) {
      const dx = e.clientX - cam.dragStartX, dy = e.clientY - cam.dragStartY;
      if (Math.hypot(dx, dy) > 5) cam.dragMoved = true;
      if (cam.dragMoved) {
        cam.targetUserPanX = Math.max(-360, Math.min(360, cam.targetUserPanX + dx));
        cam.targetUserPanY = Math.max(-280, Math.min(280, cam.targetUserPanY + dy));
        cam.dragStartX = e.clientX; cam.dragStartY = e.clientY;
      }
      return;
    }
    cam.hovered = pickHit(x, y); canvas.style.cursor = cam.hovered ? 'pointer' : 'grab';
  };
  const onUp = (e) => {
    if (!cam.dragging) return;
    cam.dragging = false;
    const [x, y] = toLocal(e);
    cam.hovered = pickHit(x, y); canvas.style.cursor = cam.hovered ? 'pointer' : 'grab';
    if (cam.dragMoved) return;
    const hit = pickHit(x, y);
    if (!hit) return;
    if (hit.kind === 'goal') {
      spawnSupernovaBurst(hit.x, hit.y, hit.color || '#34d399'); stateCtx.onToggleGoal(hit.stat, hit.horizon, hit.goalId);
    } else if (hit.kind === 'star') {
      cam.targetZoomLevel = Math.max(cam.targetZoomLevel, 0.78); cam.targetUserPanX = 0; cam.targetUserPanY = 0;
      triggerStarEvent({ stat: hit.stat, horizon: hit.horizon, kind: 'star-click' });
      playCelestialChime('star', stateCtx.soundEnabled); stateCtx.onSelectStar(hit.stat, hit.horizon);
    } else if (hit.kind === 'sphere') {
      cam.targetUserPanX = 0; cam.targetUserPanY = 0;
      if (hit.stat === stateCtx.selectedStat) {
        cam.targetZoomLevel = cam.targetZoomLevel < 0.45 ? 0.78 : 0;
        playCelestialChime(cam.targetZoomLevel > 0 ? 'zoom' : 'glide', stateCtx.soundEnabled);
      } else {
        if (cam.targetZoomLevel < -0.25) cam.targetZoomLevel = 0;
        playCelestialChime('glide', stateCtx.soundEnabled); stateCtx.onSelectSphere(hit.stat);
      }
    }
  };
  const onDblClick = (e) => {
    const [x, y] = toLocal(e);
    if (pickHit(x, y)?.kind === 'goal') return;
    cam.targetUserPanX = 0; cam.targetUserPanY = 0;
    cam.targetZoomLevel = cam.targetZoomLevel > 0.45 ? 0 : (cam.targetZoomLevel < -0.45 ? 0 : 0.85);
    playCelestialChime('zoom', stateCtx.soundEnabled);
  };
  const onWheel = (e) => {
    if (Math.abs(e.deltaY) < 2 && Math.abs(e.deltaX) < 2) return;
    e.preventDefault();
    const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    cam.targetZoomLevel = Math.max(-1, Math.min(1, cam.targetZoomLevel - Math.max(-0.28, Math.min(0.28, delta * 0.0018))));
  };
  const onKeyDown = (e) => {
    const tag = document.activeElement?.tagName;
    if (e.ctrlKey || e.metaKey || e.altKey || tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'Equal', 'Minus'].includes(e.code)) cam.heldKeys.add(e.code);
    else if (e.code === 'Space' || e.code === 'Digit0') { e.preventDefault(); resetSkyCameraView(); }
  };
  const onKeyUp = (e) => { cam.heldKeys.delete(e.code); };
  const onLeave = () => { cam.hovered = null; cam.targetPitch = 0; cam.targetCursorX = 0; cam.targetCursorY = 0; };
  const loop = (ts) => {
    if (paused) return;
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts; stepPhysics(dt); hits = renderSkyFrame(canvas, ctx, stateCtx, eco);
    activeRaf = requestAnimationFrame(loop);
  };
  const onVisChange = () => {
    if (document.hidden) { paused = true; if (activeRaf) { cancelAnimationFrame(activeRaf); activeRaf = 0; } }
    else if (paused) { paused = false; lastTs = performance.now(); activeRaf = requestAnimationFrame(loop); }
  };
  const binds = [['pointerdown', onDown], ['pointermove', onMove], ['pointerup', onUp], ['pointercancel', onUp], ['pointerleave', onLeave], ['dblclick', onDblClick]];
  binds.forEach(([ev, fn]) => canvas.addEventListener(ev, fn));
  canvas.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('keydown', onKeyDown); window.addEventListener('keyup', onKeyUp);
  document.addEventListener('visibilitychange', onVisChange);
  activeCleanup = () => {
    cam.heldKeys.clear(); binds.forEach(([ev, fn]) => canvas.removeEventListener(ev, fn));
    canvas.removeEventListener('wheel', onWheel); window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp); document.removeEventListener('visibilitychange', onVisChange);
  };
  updateTargets(); hits = renderSkyFrame(canvas, ctx, stateCtx, eco);
  if (!document.hidden) activeRaf = requestAnimationFrame(loop); else paused = true;
}
