// Ефекти сузірʼїв: 4 стани зірок, двошарові енергетичні лінії, астролябійне кільце, силуети, shockwave та підписи
import { rgbaColor } from './constellation-map.js';

const TWO_PI = Math.PI * 2;
const starSpriteCache = new Map();

function buildEmptyStarSprite(color) {
  const cv = document.createElement('canvas');
  cv.width = 36; cv.height = 36;
  const g = cv.getContext('2d');
  const c = 18;
  const halo = g.createRadialGradient(c, c, 0, c, c, 15);
  halo.addColorStop(0, 'rgba(226, 232, 240, 0.78)');
  halo.addColorStop(0.22, rgbaColor(color, 0.36));
  halo.addColorStop(0.6, rgbaColor(color, 0.1));
  halo.addColorStop(1, rgbaColor(color, 0));
  g.fillStyle = halo;
  g.beginPath(); g.arc(c, c, 15, 0, TWO_PI); g.fill();
  return cv;
}

function buildPlannedStarSprite(color) {
  const cv = document.createElement('canvas');
  cv.width = 88; cv.height = 88;
  const g = cv.getContext('2d');
  const c = 44;
  g.globalCompositeOperation = 'lighter';
  const halo = g.createRadialGradient(c, c, 0, c, c, 36);
  halo.addColorStop(0, 'rgba(255, 255, 255, 0.96)');
  halo.addColorStop(0.15, rgbaColor(color, 0.72));
  halo.addColorStop(0.45, rgbaColor(color, 0.18));
  halo.addColorStop(1, rgbaColor(color, 0));
  g.fillStyle = halo;
  g.beginPath(); g.arc(c, c, 36, 0, TWO_PI); g.fill();

  const drawRay = (rx, ry, width = 1.65) => {
    const rg = g.createLinearGradient(c - rx, c - ry, c + rx, c + ry);
    rg.addColorStop(0, 'rgba(255,255,255,0)');
    rg.addColorStop(0.44, rgbaColor(color, 0.55));
    rg.addColorStop(0.5, 'rgba(255,255,255,0.98)');
    rg.addColorStop(0.56, rgbaColor(color, 0.55));
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.strokeStyle = rg; g.lineWidth = width;
    g.beginPath(); g.moveTo(c - rx, c - ry); g.lineTo(c + rx, c + ry); g.stroke();
  };
  drawRay(38, 0, 1.7);
  drawRay(0, 38, 1.7);
  return cv;
}

function buildCompletedStarSprite(color) {
  const cv = document.createElement('canvas');
  cv.width = 116; cv.height = 116;
  const g = cv.getContext('2d');
  const c = 58;
  g.globalCompositeOperation = 'lighter';
  const bloom = g.createRadialGradient(c, c, 0, c, c, 52);
  bloom.addColorStop(0, 'rgba(255, 255, 255, 1)');
  bloom.addColorStop(0.13, 'rgba(254, 249, 195, 0.92)');
  bloom.addColorStop(0.3, rgbaColor(color, 0.56));
  bloom.addColorStop(0.62, rgbaColor(color, 0.16));
  bloom.addColorStop(1, rgbaColor(color, 0));
  g.fillStyle = bloom;
  g.beginPath(); g.arc(c, c, 52, 0, TWO_PI); g.fill();

  const drawRay = (rx, ry, width, col) => {
    const rg = g.createLinearGradient(c - rx, c - ry, c + rx, c + ry);
    rg.addColorStop(0, 'rgba(255,255,255,0)');
    rg.addColorStop(0.42, rgbaColor(col, 0.58));
    rg.addColorStop(0.5, 'rgba(255,255,255,1)');
    rg.addColorStop(0.58, rgbaColor(col, 0.58));
    rg.addColorStop(1, 'rgba(255,255,255,0)');
    g.strokeStyle = rg; g.lineWidth = width;
    g.beginPath(); g.moveTo(c - rx, c - ry); g.lineTo(c + rx, c + ry); g.stroke();
  };
  drawRay(52, 0, 2.0, color);
  drawRay(0, 52, 2.0, color);
  g.globalAlpha = 0.68;
  drawRay(28, 28, 1.35, '#fef08a');
  drawRay(28, -28, 1.35, '#fef08a');
  return cv;
}

export function getStarSprites(color) {
  if (!starSpriteCache.has(color)) {
    starSpriteCache.set(color, {
      empty: buildEmptyStarSprite(color),
      planned: buildPlannedStarSprite(color),
      completed: buildCompletedStarSprite(color)
    });
  }
  return starSpriteCache.get(color);
}

export function drawMythicSilhouette(ctx, def, cx, cy, sc, color, alpha) {
  if (!def.silhouette || alpha <= 0.008) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  for (const poly of def.silhouette) {
    ctx.beginPath();
    poly.forEach(([u, v], idx) => {
      const px = cx + u * sc, py = cy + v * sc;
      if (idx === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    if (poly.length > 3) {
      ctx.fillStyle = rgbaColor(color, alpha * 0.45);
      ctx.fill();
    }
    ctx.strokeStyle = rgbaColor(color, alpha * 0.48);
    ctx.lineWidth = 4.2;
    ctx.stroke();
    ctx.strokeStyle = rgbaColor('#e2e8f0', alpha * 0.55);
    ctx.lineWidth = 1.05;
    ctx.stroke();
  }
  ctx.restore();
}

export function drawConstellationEdges(ctx, { def, pts, starMeta, color, alpha, isSel, hoveredStarIdx, time, overview }) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';
  ctx.setLineDash([]);

  for (let eIdx = 0; eIdx < def.edges.length; eIdx++) {
    const [a, b] = def.edges[eIdx];
    const [x1, y1] = pts[a], [x2, y2] = pts[b];
    const stA = starMeta[a]?.info, stB = starMeta[b]?.info;
    const isAdjHover = hoveredStarIdx !== -1 && (a === hoveredStarIdx || b === hoveredStarIdx);
    const hasProgress = Boolean(stA?.completed || stB?.completed || stA?.inProgress || stB?.inProgress);
    const bothDone = Boolean(stA?.completed && stB?.completed);
    const hasPlan = Boolean(stA?.filled || stB?.filled);
    const baseVis = isSel ? 0.92 : (0.45 + overview * 0.42);
    const hovBoost = isAdjHover ? 0.42 : 0;

    if (hasProgress || isAdjHover) {
      const beamColor = bothDone ? '#fde047' : color;
      const glowAlpha = Math.min(1, alpha * (baseVis * 0.46 + hovBoost * 0.5));
      const coreAlpha = Math.min(1, alpha * (baseVis * 0.86 + hovBoost * 0.3));
      // Outer soft glow pass
      ctx.strokeStyle = rgbaColor(beamColor, glowAlpha);
      ctx.lineWidth = isSel ? (isAdjHover ? 6.4 : 4.8) : 2.8;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      // Crisp bright inner core
      ctx.strokeStyle = rgbaColor(bothDone ? '#fef9c3' : '#f8fafc', coreAlpha);
      ctx.lineWidth = isSel ? (isAdjHover ? 1.8 : 1.35) : 0.95;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();

      // Occasional slow light pulse travelling between stars (with quiet rest intervals)
      if (hasProgress) {
        const period = 5.6 + (eIdx % 4) * 1.15;
        const phase = (time + eIdx * 1.73) % period;
        const travelDur = 1.45;
        if (phase < travelDur) {
          const p = phase / travelDur;
          const tailP = Math.max(0, p - 0.16);
          const px = x1 + (x2 - x1) * p, py = y1 + (y2 - y1) * p;
          const tx = x1 + (x2 - x1) * tailP, ty = y1 + (y2 - y1) * tailP;
          const fade = Math.sin(p * Math.PI);
          const pg = ctx.createLinearGradient(tx, ty, px, py);
          pg.addColorStop(0, rgbaColor(beamColor, 0));
          pg.addColorStop(1, rgbaColor('#ffffff', alpha * 0.92 * fade));
          ctx.strokeStyle = pg;
          ctx.lineWidth = isSel ? 2.4 : 1.5;
          ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(px, py); ctx.stroke();
          ctx.fillStyle = rgbaColor('#ffffff', alpha * 0.95 * fade);
          ctx.beginPath(); ctx.arc(px, py, isSel ? 2.2 : 1.4, 0, TWO_PI); ctx.fill();
        }
      }
    } else if (hasPlan) {
      // Planned edge: clear sphere-colored glow + delicate light core
      ctx.strokeStyle = rgbaColor(color, alpha * baseVis * 0.34);
      ctx.lineWidth = isSel ? 3.8 : 2.1;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      ctx.strokeStyle = rgbaColor('#e2e8f0', alpha * baseVis * 0.62);
      ctx.lineWidth = isSel ? 1.05 : 0.78;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    } else {
      // Empty edge: faint solid energy filament (15-20% opacity)
      ctx.strokeStyle = rgbaColor(color, alpha * (isSel ? 0.2 : 0.16));
      ctx.lineWidth = isSel ? 1.15 : 0.85;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawAstrolabeRing(ctx, sx, sy, radius, color, alpha, time, isActive) {
  const pulse = 1 + 0.045 * Math.sin(time * 2.4);
  const rOut = radius * pulse;
  const rIn = radius * 0.72 * (2 - pulse);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.translate(sx, sy);

  // Outer counter-rotating pair of thin arcs
  ctx.save();
  ctx.rotate(time * 0.42);
  ctx.strokeStyle = rgbaColor(isActive ? '#fef08a' : '#f8fafc', alpha * (isActive ? 0.86 : 0.62));
  ctx.lineWidth = 1.25;
  for (let i = 0; i < 2; i++) {
    const start = i * Math.PI + 0.28;
    ctx.beginPath(); ctx.arc(0, 0, rOut, start, start + 1.85); ctx.stroke();
    // Subtle astrolabe notch
    const nx = Math.cos(start + 0.925), ny = Math.sin(start + 0.925);
    ctx.beginPath();
    ctx.moveTo(nx * (rOut - 2.2), ny * (rOut - 2.2));
    ctx.lineTo(nx * (rOut + 2.6), ny * (rOut + 2.6));
    ctx.stroke();
  }
  ctx.restore();

  // Inner opposite-rotating thin arcs in sphere color
  ctx.save();
  ctx.rotate(-time * 0.62);
  ctx.strokeStyle = rgbaColor(color, alpha * (isActive ? 0.76 : 0.48));
  ctx.lineWidth = 0.95;
  for (let i = 0; i < 2; i++) {
    const start = i * Math.PI + 0.65;
    ctx.beginPath(); ctx.arc(0, 0, rIn, start, start + 1.38); ctx.stroke();
  }
  ctx.restore();

  ctx.restore();
}

export function drawCompletedOrbiters(ctx, sx, sy, radius, color, alpha, time, seed) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) {
    const ang = time * (0.65 + i * 0.22) + seed * 1.9 + i * 2.1;
    const rr = radius * (0.78 + i * 0.18);
    const ox = sx + Math.cos(ang) * rr;
    const oy = sy + Math.sin(ang) * rr * 0.72;
    const tw = 0.55 + 0.45 * Math.sin(time * 3.1 + i * 1.7 + seed);
    ctx.fillStyle = rgbaColor(i === 0 ? '#fef9c3' : color, alpha * 0.8 * tw);
    ctx.beginPath(); ctx.arc(ox, oy, i === 0 ? 1.6 : 1.25, 0, TWO_PI); ctx.fill();
  }
  ctx.restore();
}

export function drawStarEvents(ctx, shockwaves, sparks) {
  if (!shockwaves.length && !sparks.length) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  for (const sw of shockwaves) {
    const p = 1 - sw.life;
    const ease = 1 - Math.pow(1 - p, 3);
    const r = 6 + ease * sw.maxR;
    ctx.strokeStyle = rgbaColor(sw.color, sw.life * 0.48);
    ctx.lineWidth = 4.2 * sw.life;
    ctx.beginPath(); ctx.arc(sw.x, sw.y, r, 0, TWO_PI); ctx.stroke();
    ctx.strokeStyle = rgbaColor('#ffffff', sw.life * 0.88);
    ctx.lineWidth = 1.3 * sw.life;
    ctx.beginPath(); ctx.arc(sw.x, sw.y, r, 0, TWO_PI); ctx.stroke();
  }

  for (const sp of sparks) {
    const p = Math.min(1, sp.progress);
    const tailP = Math.max(0, p - 0.22);
    const x = sp.x1 + (sp.x2 - sp.x1) * p;
    const y = sp.y1 + (sp.y2 - sp.y1) * p;
    const tx = sp.x1 + (sp.x2 - sp.x1) * tailP;
    const ty = sp.y1 + (sp.y2 - sp.y1) * tailP;
    const al = Math.sin(Math.min(1, p) * Math.PI * 0.85 + 0.15);
    const gr = ctx.createLinearGradient(tx, ty, x, y);
    gr.addColorStop(0, rgbaColor(sp.color, 0));
    gr.addColorStop(0.6, rgbaColor(sp.color, 0.72 * al));
    gr.addColorStop(1, `rgba(255,255,255,${0.98 * al})`);
    ctx.strokeStyle = gr;
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(x, y); ctx.stroke();
    ctx.fillStyle = `rgba(255,255,255,${0.98 * al})`;
    ctx.beginPath(); ctx.arc(x, y, 2.8, 0, TWO_PI); ctx.fill();
  }

  ctx.restore();
}

export function drawSkyLabel(ctx, text, x, y, { active = false, hovered = false, done = false, align = 'center' } = {}) {
  ctx.save();
  const hi = active || hovered;
  ctx.font = hi ? '600 12px system-ui, -apple-system, sans-serif' : '500 11px system-ui, -apple-system, sans-serif';
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';

  // Soft dark translucent pill backdrop for crisp legibility over bright bloom
  const padX = hi ? 7 : 5.5;
  const boxH = hi ? 20 : 18;
  const tw = ctx.measureText(text).width;
  const boxW = tw + padX * 2;
  const bx = align === 'left' ? x - padX : align === 'right' ? x - tw - padX : x - boxW / 2;
  const by = y - boxH / 2;
  const rad = 5;

  ctx.fillStyle = hi ? 'rgba(4, 9, 22, 0.82)' : 'rgba(3, 7, 18, 0.66)';
  ctx.beginPath();
  ctx.moveTo(bx + rad, by);
  ctx.lineTo(bx + boxW - rad, by);
  ctx.quadraticCurveTo(bx + boxW, by, bx + boxW, by + rad);
  ctx.lineTo(bx + boxW, by + boxH - rad);
  ctx.quadraticCurveTo(bx + boxW, by + boxH, bx + boxW - rad, by + boxH);
  ctx.lineTo(bx + rad, by + boxH);
  ctx.quadraticCurveTo(bx, by + boxH, bx, by + boxH - rad);
  ctx.lineTo(bx, by + rad);
  ctx.quadraticCurveTo(bx, by, bx + rad, by);
  ctx.closePath();
  ctx.fill();

  if (hi) {
    ctx.strokeStyle = hovered ? 'rgba(248, 250, 252, 0.34)' : 'rgba(254, 240, 138, 0.32)';
    ctx.lineWidth = 0.85;
    ctx.stroke();
  }

  ctx.fillStyle = done ? '#86efac' : active ? '#fef08a' : hovered ? '#ffffff' : '#e2e8f0';
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

export function renderGoalSatellites(ctx, hits, { h, rightSafe, safeTop, safeBottom, st, hObj, cell, sx, sy, alpha, isActStar, sprites, zoom, hovered }) {
  const zAl = Math.min(1, (zoom - 0.3) / 0.5) * alpha;
  const shown = cell.goals.slice(0, isActStar ? 8 : 3);
  const satR = (isActStar ? 86 : 38) * (0.72 + zoom * 0.28);
  const startAng = shown.length <= 3 ? -Math.PI * 0.78 : -Math.PI * 0.92;
  const span = shown.length <= 3 ? Math.PI * 0.56 : Math.PI * 1.15;
  const maxY = h - safeBottom - 18;
  shown.forEach((g, gi) => {
    const ang = shown.length === 1 ? -Math.PI * 0.5 : startAng + (gi * span) / (shown.length - 1);
    const gx = Math.max(46, Math.min(rightSafe - 46, sx + Math.cos(ang) * satR));
    const gy = Math.max(safeTop + 14, Math.min(maxY, sy + Math.sin(ang) * satR));
    const gCol = g.done ? '#34d399' : st.color;
    const gHov = hovered?.kind === 'goal' && hovered.goalId === g.id;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = rgbaColor(gCol, zAl * (isActStar ? 0.56 : 0.22));
    ctx.lineWidth = isActStar ? 1.15 : 0.8;
    ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(gx, gy); ctx.stroke();
    const spr = g.done ? sprites.completed : sprites.planned;
    const fs = gHov ? 36 : g.done ? 30 : 24;
    ctx.globalAlpha = zAl;
    ctx.drawImage(spr, gx - fs / 2, gy - fs / 2, fs, fs);
    ctx.restore();
    if (isActStar && zAl > 0.5) {
      const shortG = g.text.length > 26 ? `${g.text.slice(0, 24)}…` : g.text;
      const align = gx < sx - 16 ? 'right' : gx > sx + 16 ? 'left' : 'center';
      const tx = gx + (align === 'left' ? 14 : align === 'right' ? -14 : 0);
      const ty = gy + (align === 'center' ? (gy <= sy ? -16 : 16) : 0);
      drawSkyLabel(ctx, shortG, tx, ty, { active: gHov, hovered: gHov, done: g.done, align });
    }
    hits.push({ kind: 'goal', stat: st.key, horizon: hObj.id, goalId: g.id, x: gx, y: gy, r: 16, color: gCol, priority: 4 });
  });
}
