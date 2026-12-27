// Модуль «Зоряна мапа сузірʼїв» (Skyrim-style): 8 унікальних сузірʼїв, зум, SMIL-анімації та паралакс
import { escapeHtml } from './utils.js';
import { KOVCHEG_STATS, STAT_MAP, getStatProgress, normalizeRoadmap } from './kovcheg-store.js';

export const CONSTELLATIONS = {
  body: {
    name: 'Сузірʼя Щита',
    stars: [[0, -0.92], [0.76, -0.34], [0, 0.94], [-0.76, -0.34], [0.52, 0.34], [-0.52, 0.34], [0, -0.1], [0, 0.36]],
    edges: [[0, 1], [1, 4], [4, 2], [2, 5], [5, 3], [3, 0], [0, 6], [6, 2], [3, 6], [6, 1]]
  },
  finance: {
    name: 'Сузірʼя Корони',
    stars: [[-0.86, -0.44], [0, -0.92], [0.86, -0.44], [0.64, 0.56], [-0.64, 0.56], [0, 0.14], [-0.36, -0.14], [0.36, -0.14]],
    edges: [[4, 0], [0, 6], [6, 1], [1, 7], [7, 2], [2, 3], [3, 4], [1, 5], [5, 3], [5, 4]]
  },
  craft: {
    name: 'Сузірʼя Стріли',
    stars: [[-0.88, 0.2], [0.02, -0.1], [0.94, 0], [0.16, -0.78], [0.16, 0.78], [-0.42, -0.46], [-0.42, 0.56], [0.48, 0]],
    edges: [[0, 1], [1, 7], [7, 2], [2, 3], [3, 1], [2, 4], [4, 1], [5, 0], [6, 0]]
  },
  intellect: {
    name: 'Сузірʼя Сови',
    stars: [[-0.86, -0.32], [0, -0.72], [0.86, -0.32], [0, 0.78], [-0.56, 0.34], [0.56, 0.34], [-0.28, -0.18], [0.28, -0.18]],
    edges: [[0, 1], [1, 2], [0, 4], [4, 3], [3, 5], [5, 2], [1, 6], [1, 7], [6, 3], [7, 3], [6, 7]]
  },
  discipline: {
    name: 'Сузірʼя Меча',
    stars: [[0, -0.96], [0, -0.14], [0, 0.54], [0, 0.96], [-0.72, 0.44], [0.72, 0.44], [-0.26, -0.48], [0.26, -0.48]],
    edges: [[0, 1], [1, 2], [2, 3], [4, 2], [2, 5], [0, 6], [6, 1], [0, 7], [7, 1]]
  },
  social: {
    name: 'Сузірʼя Мосту',
    stars: [[-0.88, 0.14], [-0.34, -0.68], [0.34, -0.68], [0.88, 0.14], [0, 0.82], [-0.48, 0.44], [0.48, 0.44], [0, -0.18]],
    edges: [[0, 1], [1, 7], [7, 2], [2, 3], [0, 5], [5, 4], [4, 6], [6, 3], [1, 2]]
  },
  home: {
    name: 'Сузірʼя Дому',
    stars: [[0, -0.92], [0.82, -0.12], [0.64, 0.76], [-0.64, 0.76], [-0.82, -0.12], [0, 0.16], [0, 0.76], [0.46, -0.5]],
    edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 0], [4, 1], [0, 5], [5, 6]]
  },
  energy: {
    name: 'Сузірʼя Фенікса',
    stars: [[-0.92, -0.52], [0, -0.78], [0.92, -0.52], [0, 0.88], [-0.62, 0.24], [0.62, 0.24], [0, -0.08], [-0.32, 0.56]],
    edges: [[0, 6], [6, 2], [1, 6], [6, 3], [0, 4], [4, 6], [2, 5], [5, 6], [4, 7], [7, 3]]
  }
};

function makeSeededBgStars(count = 64, w = 680, h = 560) {
  let seed = 4219;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  const palette = ['#ffffff', '#e0f2fe', '#fef3c7', '#e9d5ff', '#a7f3d0'];
  const out = [];
  for (let i = 0; i < count; i++) {
    const x = (rnd() * w).toFixed(1);
    const y = (rnd() * h).toFixed(1);
    const r = (0.55 + rnd() * 1.25).toFixed(2);
    const baseOp = (0.18 + rnd() * 0.58).toFixed(2);
    const dur = (2.6 + rnd() * 4.4).toFixed(1);
    const begin = (rnd() * 3.5).toFixed(1);
    const fill = palette[i % palette.length];
    const anim = i % 3 === 0
      ? `<animate attributeName="opacity" values="${baseOp};0.95;${baseOp}" dur="${dur}s" begin="${begin}s" repeatCount="indefinite"/>`
      : '';
    out.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" opacity="${baseOp}">${anim}</circle>`);
  }
  return out.join('');
}

const BG_STARS_SVG = makeSeededBgStars(68, 680, 560);

function getHorizonCellStatus(cell) {
  const goals = Array.isArray(cell?.goals) ? cell.goals : [];
  const total = goals.length;
  const done = goals.filter((g) => g.done).length;
  const filled = Boolean(cell?.vision || total > 0);
  const completed = total > 0 && done === total;
  return { total, done, filled, completed };
}

function renderStarGlyph(x, y, color, { major, filled, completed, active, scale = 1, pulseDur = '2.8s' }) {
  const rx = x.toFixed(1);
  const ry = y.toFixed(1);
  const s = scale;
  if (!major) {
    return `<circle cx="${rx}" cy="${ry}" r="${(1.8 * s).toFixed(1)}" fill="${color}" opacity="0.48" />`;
  }
  const coreR = (completed ? 4.2 : filled ? 3.4 : active ? 3.2 : 2.5) * s;
  const rayLen = (completed ? 12.5 : filled ? 8.8 : active ? 7.6 : 5.2) * s;
  const haloR = (completed ? 12 : filled ? 8.5 : active ? 7.8 : 4.8) * s;
  const rays = `M ${rx} ${(y - rayLen).toFixed(1)} L ${(x + 1.5 * s).toFixed(1)} ${(y - 1.5 * s).toFixed(1)} L ${(x + rayLen).toFixed(1)} ${ry} L ${(x + 1.5 * s).toFixed(1)} ${(y + 1.5 * s).toFixed(1)} L ${rx} ${(y + rayLen).toFixed(1)} L ${(x - 1.5 * s).toFixed(1)} ${(y + 1.5 * s).toFixed(1)} L ${(x - rayLen).toFixed(1)} ${ry} L ${(x - 1.5 * s).toFixed(1)} ${(y - 1.5 * s).toFixed(1)} Z`;

  const supernovaRing = completed ? `
    <g transform="translate(${rx} ${ry})">
      <path d="M 0 ${(-rayLen * 0.85).toFixed(1)} L 0 ${(rayLen * 0.85).toFixed(1)} M ${(-rayLen * 0.85).toFixed(1)} 0 L ${(rayLen * 0.85).toFixed(1)} 0" stroke="#ffffff" stroke-width="${(0.9 * s).toFixed(1)}" opacity="0.65">
        <animateTransform attributeName="transform" type="rotate" from="45" to="405" dur="14s" repeatCount="indefinite"/>
      </path>
    </g>` : '';

  const reticle = active ? `
    <circle cx="${rx}" cy="${ry}" r="${(9.8 * s).toFixed(1)}" fill="none" stroke="${color}" stroke-width="${(1.15 * s).toFixed(1)}" stroke-dasharray="3 2.5" opacity="0.92">
      <animateTransform attributeName="transform" type="rotate" from="0 ${rx} ${ry}" to="360 ${rx} ${ry}" dur="12s" repeatCount="indefinite"/>
    </circle>` : '';

  const pulse = (filled || active || completed)
    ? `<animate attributeName="opacity" values="0.35;0.82;0.35" dur="${pulseDur}" repeatCount="indefinite"/>`
    : '';

  return `
    ${reticle}
    <circle cx="${rx}" cy="${ry}" r="${haloR.toFixed(1)}" fill="${color}" opacity="${completed ? '0.45' : filled ? '0.32' : active ? '0.28' : '0.12'}" filter="url(#cstGlow)">${pulse}</circle>
    <path d="${rays}" fill="${filled || completed || active ? '#ffffff' : color}" opacity="${completed ? '0.96' : filled ? '0.84' : active ? '0.78' : '0.42'}" />
    ${supernovaRing}
    <circle cx="${rx}" cy="${ry}" r="${coreR.toFixed(1)}" fill="${filled || completed ? '#ffffff' : '#0c1220'}" stroke="${color}" stroke-width="${(1.4 * s).toFixed(1)}" />`;
}

function renderSharedDefs() {
  return `
    <defs>
      <radialGradient id="cstSkyBg" cx="50%" cy="46%" r="65%">
        <stop offset="0%" stop-color="#141e38" />
        <stop offset="48%" stop-color="#0b1020" />
        <stop offset="100%" stop-color="#050811" />
      </radialGradient>
      <radialGradient id="cstAurora1" cx="24%" cy="22%" r="48%">
        <stop offset="0%" stop-color="#14b8a6" stop-opacity="0.22" />
        <stop offset="55%" stop-color="#38bdf8" stop-opacity="0.06" />
        <stop offset="100%" stop-color="#050811" stop-opacity="0" />
      </radialGradient>
      <radialGradient id="cstAurora2" cx="78%" cy="68%" r="46%">
        <stop offset="0%" stop-color="#a855f7" stop-opacity="0.2" />
        <stop offset="50%" stop-color="#6366f1" stop-opacity="0.06" />
        <stop offset="100%" stop-color="#050811" stop-opacity="0" />
      </radialGradient>
      <filter id="cstGlow" x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="3.4" result="b" />
        <feMerge><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
      </filter>
      <filter id="cstNebula" x="-80%" y="-80%" width="260%" height="260%">
        <feGaussianBlur stdDeviation="16" />
      </filter>
    </defs>`;
}

export function renderConstellationSky({ kov, ark, horizons, selectedStat, selectedHorizon }) {
  const cx = 340, cy = 280;
  const ringR = 160;
  const constScale = 44;
  const rm = normalizeRoadmap(kov?.roadmap);

  const rings = [72, 134, 198, 244].map((r, i) => `
    <circle class="cst-ring${i === 2 ? ' is-accent' : ''}" cx="${cx}" cy="${cy}" r="${r}" />`).join('');

  const spokes = KOVCHEG_STATS.map((_, i) => {
    const ang = -Math.PI / 2 + (i * 2 * Math.PI) / 8;
    const x2 = (cx + 244 * Math.cos(ang)).toFixed(1);
    const y2 = (cy + 244 * Math.sin(ang)).toFixed(1);
    return `<line class="cst-spoke" x1="${cx}" y1="${cy}" x2="${x2}" y2="${y2}" />`;
  }).join('');

  let selectedTooltip = '';

  const clusters = KOVCHEG_STATS.map((st, idx) => {
    const ang = -Math.PI / 2 + (idx * 2 * Math.PI) / 8;
    const ox = cx + ringR * Math.cos(ang);
    const oy = cy + ringR * Math.sin(ang);
    const def = CONSTELLATIONS[st.key] || CONSTELLATIONS.body;
    const prog = getStatProgress(kov?.stats?.[st.key]?.xp || 0);
    const isSel = st.key === selectedStat;
    const sphereRm = rm[st.key] || {};

    const pts = def.stars.map(([u, v]) => [ox + u * constScale, oy + v * constScale]);
    const nebulaOp = Math.min(0.46, 0.1 + (prog.level - 1) * 0.08 + (isSel ? 0.14 : 0)).toFixed(2);
    const nebulaR = (42 + Math.min(20, (prog.level - 1) * 4) + (isSel ? 10 : 0)).toFixed(1);

    const edgesHtml = def.edges.map(([a, b]) => {
      const [x1, y1] = pts[a];
      const [x2, y2] = pts[b];
      const baseLine = `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${st.color}" stroke-width="${isSel ? '1.65' : '1.05'}" stroke-opacity="${isSel ? '0.88' : (0.34 + Math.min(0.32, (prog.level - 1) * 0.09)).toFixed(2)}" />`;
      if (!isSel) return baseLine;
      return `${baseLine}<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#ffffff" stroke-width="1.4" stroke-opacity="0.72" stroke-dasharray="5 22"><animate attributeName="stroke-dashoffset" from="27" to="0" dur="2.6s" repeatCount="indefinite"/></line>`;
    }).join('');

    const starsHtml = pts.map(([sx, sy], sIdx) => {
      const hObj = horizons[sIdx] || null;
      if (!hObj) {
        return renderStarGlyph(sx, sy, st.color, { major: false, scale: isSel ? 1.05 : 0.85 });
      }
      const status = getHorizonCellStatus(sphereRm[hObj.id]);
      const isActiveStar = isSel && hObj.id === selectedHorizon;
      const glyph = renderStarGlyph(sx, sy, st.color, {
        major: true, filled: status.filled, completed: status.completed,
        active: isActiveStar, scale: isSel ? 1.06 : 0.82, pulseDur: `${(2.2 + (sIdx % 3) * 0.7).toFixed(1)}s`
      });
      const lblY = (sy < oy ? sy - 11 : sy + 15).toFixed(1);
      const starLbl = isSel
        ? `<text class="cst-h-lbl${isActiveStar ? ' is-active' : ''}" x="${sx.toFixed(1)}" y="${lblY}" text-anchor="middle">${escapeHtml(hObj.star)}</text>`
        : '';
      return `
        <g class="cst-star-hit" data-action="rm-select-star" data-stat="${escapeHtml(st.key)}" data-horizon="${escapeHtml(hObj.id)}" role="button" tabindex="0">
          <title>${escapeHtml(st.name)} · ${escapeHtml(hObj.label)} (${status.done}/${status.total})</title>
          <circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="${isSel ? '12' : '9'}" fill="transparent" />
          ${glyph}${starLbl}
        </g>`;
    }).join('');

    const lblR = 236;
    const lx = cx + lblR * Math.cos(ang);
    const ly = cy + lblR * Math.sin(ang);
    const anchor = Math.abs(Math.cos(ang)) < 0.25 ? 'middle' : Math.cos(ang) > 0 ? 'start' : 'end';
    const adjLx = lx + (anchor === 'start' ? 6 : anchor === 'end' ? -6 : 0);
    const adjLy = ly + (Math.sin(ang) < -0.7 ? -6 : Math.sin(ang) > 0.7 ? 14 : 4);

    if (isSel) {
      const tx = Math.max(92, Math.min(588, ox + (ox > cx ? -10 : 10)));
      const ty = oy < cy ? Math.min(516, oy + 62) : Math.max(24, oy - 78);
      const barW = Math.round((prog.pct / 100) * 124);
      selectedTooltip = `
        <g class="cst-hud-tip" transform="translate(${(tx - 78).toFixed(1)} ${ty.toFixed(1)})" pointer-events="none">
          <rect x="0" y="0" width="156" height="44" rx="5" fill="rgba(7, 11, 22, 0.9)" stroke="${st.color}" stroke-opacity="0.72" stroke-width="1" />
          <path d="M 0 8 L 0 0 L 8 0 M 148 0 L 156 0 L 156 8 M 0 36 L 0 44 L 8 44 M 148 44 L 156 44 L 156 36" fill="none" stroke="${st.color}" stroke-width="1.35" />
          <text x="10" y="16" class="cst-tip-title">${escapeHtml(st.short)} · Р${prog.level}</text>
          <text x="146" y="16" text-anchor="end" class="cst-tip-xp">${prog.currentXp}/${prog.nextXp} XP</text>
          <rect x="10" y="24" width="136" height="4" rx="2" fill="rgba(148,163,184,0.22)" />
          <rect x="10" y="24" width="${Math.max(4, barW)}" height="4" rx="2" fill="${st.color}" />
          <text x="10" y="39" class="cst-tip-sub">${escapeHtml(def.name)}</text>
        </g>`;
    }

    return `
      <g class="cst-cluster${isSel ? ' is-selected' : ''}" data-action="rm-select-sphere" data-rm-dblzoom="${escapeHtml(st.key)}" data-stat="${escapeHtml(st.key)}" role="button" tabindex="0">
        <circle cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" r="${nebulaR}" fill="${st.color}" opacity="${nebulaOp}" filter="url(#cstNebula)" />
        <circle cx="${ox.toFixed(1)}" cy="${oy.toFixed(1)}" r="54" fill="transparent" />
        ${edgesHtml}
        ${starsHtml}
        <text class="cst-sphere-lbl${isSel ? ' is-selected' : ''}" x="${adjLx.toFixed(1)}" y="${adjLy.toFixed(1)}" text-anchor="${anchor}" style="--st-c:${st.color}">${escapeHtml(st.short)} · Р${prog.level}</text>
      </g>`;
  }).join('');

  return `
    <svg class="cst-svg" viewBox="0 0 680 560" role="img" aria-label="Зоряна мапа 8 сузірʼїв розвитку">
      ${renderSharedDefs()}
      <rect width="680" height="560" fill="url(#cstSkyBg)" />
      <g class="cst-parallax-bg">
        <rect width="680" height="560" fill="url(#cstAurora1)" />
        <rect width="680" height="560" fill="url(#cstAurora2)" />
        ${BG_STARS_SVG}
      </g>
      <g class="cst-parallax-fg">
        ${rings}${spokes}
        <g class="cst-core" pointer-events="none">
          <circle cx="${cx}" cy="${cy}" r="42" fill="rgba(7, 11, 22, 0.76)" stroke="rgba(212, 168, 83, 0.42)" stroke-width="1.1" />
          <circle cx="${cx}" cy="${cy}" r="35" fill="none" stroke="rgba(56, 189, 248, 0.25)" stroke-width="1" stroke-dasharray="3 4">
            <animateTransform attributeName="transform" type="rotate" from="0 ${cx} ${cy}" to="360 ${cx} ${cy}" dur="48s" repeatCount="indefinite"/>
          </circle>
          <text x="${cx}" y="${cy - 4}" text-anchor="middle" class="cst-core-lvl">РІВ. ${ark.level}</text>
          <text x="${cx}" y="${cy + 13}" text-anchor="middle" class="cst-core-xp">${ark.totalXp} XP</text>
        </g>
        ${clusters}
        ${selectedTooltip}
      </g>
    </svg>`;
}

export function renderConstellationZoom({ kov, horizons, selectedStat, selectedHorizon }) {
  const st = STAT_MAP[selectedStat] || KOVCHEG_STATS[0];
  const def = CONSTELLATIONS[st.key] || CONSTELLATIONS.body;
  const prog = getStatProgress(kov?.stats?.[st.key]?.xp || 0);
  const rm = normalizeRoadmap(kov?.roadmap);
  const sphereRm = rm[st.key] || {};
  const cx = 340, cy = 285, scale = 158;
  const pts = def.stars.map(([u, v]) => [cx + u * scale, cy + v * scale]);

  const edgesHtml = def.edges.map(([a, b]) => {
    const [x1, y1] = pts[a];
    const [x2, y2] = pts[b];
    return `
      <line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${st.color}" stroke-width="2.2" stroke-opacity="0.72" />
      <line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="#ffffff" stroke-width="1.5" stroke-opacity="0.75" stroke-dasharray="8 34">
        <animate attributeName="stroke-dashoffset" from="42" to="0" dur="3.1s" repeatCount="indefinite"/>
      </line>`;
  }).join('');

  let satellitesHtml = '';
  const starsHtml = pts.map(([sx, sy], sIdx) => {
    const hObj = horizons[sIdx] || null;
    if (!hObj) {
      return renderStarGlyph(sx, sy, st.color, { major: false, scale: 1.5 });
    }
    const cell = sphereRm[hObj.id] || { vision: '', goals: [] };
    const status = getHorizonCellStatus(cell);
    const isAct = hObj.id === selectedHorizon;

    if (cell.goals.length) {
      const baseAng = Math.atan2(sy - cy, sx - cx);
      const count = cell.goals.length;
      const spread = Math.min(Math.PI * 1.15, Math.max(0.7, count * 0.42));
      const satR = isAct ? 56 : 34;
      cell.goals.slice(0, isAct ? 8 : 4).forEach((g, gi) => {
        const offset = count === 1 ? 0 : -spread / 2 + (gi * spread) / (Math.min(count, isAct ? 8 : 4) - 1);
        const a = baseAng + offset;
        const gx = Math.max(46, Math.min(634, sx + satR * Math.cos(a)));
        const gy = Math.max(48, Math.min(522, sy + satR * Math.sin(a)));
        const gColor = g.done ? '#34d399' : st.color;
        const shortTxt = g.text.length > 24 ? `${g.text.slice(0, 22)}…` : g.text;
        const tAnchor = gx < sx - 8 ? 'end' : gx > sx + 8 ? 'start' : 'middle';
        const tx = gx + (tAnchor === 'start' ? 9 : tAnchor === 'end' ? -9 : 0);
        const ty = gy + (tAnchor === 'middle' ? (gy < sy ? -10 : 16) : 4);
        satellitesHtml += `
          <g class="cst-sat-goal${g.done ? ' is-done' : ''}" data-action="rm-toggle-goal" data-stat="${escapeHtml(st.key)}" data-horizon="${escapeHtml(hObj.id)}" data-goal-id="${escapeHtml(g.id)}" role="button" tabindex="0">
            <title>${escapeHtml(g.text)} (${g.done ? 'виконано' : 'клік — позначити виконаною'})</title>
            <line x1="${sx.toFixed(1)}" y1="${sy.toFixed(1)}" x2="${gx.toFixed(1)}" y2="${gy.toFixed(1)}" stroke="${gColor}" stroke-width="${isAct ? '1.1' : '0.75'}" stroke-dasharray="2.5 2.5" opacity="${isAct ? '0.68' : '0.32'}" />
            <circle cx="${gx.toFixed(1)}" cy="${gy.toFixed(1)}" r="10" fill="transparent" />
            <circle cx="${gx.toFixed(1)}" cy="${gy.toFixed(1)}" r="${g.done ? '4.2' : '3.2'}" fill="${g.done ? '#34d399' : '#0f172a'}" stroke="${gColor}" stroke-width="1.5" />
            ${isAct ? `<text class="cst-sat-lbl${g.done ? ' is-done' : ''}" x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="${tAnchor}">${escapeHtml(shortTxt)}</text>` : ''}
          </g>`;
      });
    }

    const glyph = renderStarGlyph(sx, sy, st.color, {
      major: true, filled: status.filled, completed: status.completed,
      active: isAct, scale: isAct ? 1.55 : 1.25, pulseDur: `${(2.3 + (sIdx % 3) * 0.6).toFixed(1)}s`
    });
    const lblY = (sy < cy ? sy - 20 : sy + 27).toFixed(1);
    const countTxt = status.total ? ` (${status.done}/${status.total})` : '';
    return `
      <g class="cst-star-hit" data-action="rm-select-star" data-stat="${escapeHtml(st.key)}" data-horizon="${escapeHtml(hObj.id)}" role="button" tabindex="0">
        <circle cx="${sx.toFixed(1)}" cy="${sy.toFixed(1)}" r="20" fill="transparent" />
        ${glyph}
        <text class="cst-zoom-lbl${isAct ? ' is-active' : ''}" x="${sx.toFixed(1)}" y="${lblY}" text-anchor="middle">${escapeHtml(hObj.short)}${escapeHtml(countTxt)}</text>
      </g>`;
  }).join('');

  return `
    <svg class="cst-svg is-zoomed" viewBox="0 0 680 560" data-rm-dblunzoom="1" role="img" aria-label="${escapeHtml(def.name)}: наближення">
      ${renderSharedDefs()}
      <rect width="680" height="560" fill="url(#cstSkyBg)" />
      <g class="cst-parallax-bg">
        <ellipse cx="${cx}" cy="${cy}" rx="250" ry="185" fill="${st.color}" opacity="0.22" filter="url(#cstNebula)" />
        <ellipse cx="${cx + 55}" cy="${cy - 35}" rx="150" ry="110" fill="#ffffff" opacity="0.06" filter="url(#cstNebula)" />
        ${BG_STARS_SVG}
      </g>
      <g class="cst-parallax-fg">
        <circle class="cst-ring" cx="${cx}" cy="${cy}" r="228" />
        <circle class="cst-ring is-accent" cx="${cx}" cy="${cy}" r="142" />
        ${edgesHtml}
        ${satellitesHtml}
        ${starsHtml}
        <g pointer-events="none">
          <text x="18" y="528" class="cst-zoom-title">${escapeHtml(def.name)} · ${escapeHtml(st.name)}</text>
          <text x="18" y="545" class="cst-zoom-sub">Рівень ${prog.level} (${prog.currentXp}/${prog.nextXp} XP) · Клік по зірці-цілі відмічає виконання</text>
        </g>
      </g>
    </svg>`;
}

export function renderMiniConstellation(statKey, kov, horizons, size = 48) {
  const st = STAT_MAP[statKey] || KOVCHEG_STATS[0];
  const def = CONSTELLATIONS[st.key] || CONSTELLATIONS.body;
  const rm = normalizeRoadmap(kov?.roadmap)[st.key] || {};
  const cx = 28, cy = 28, sc = 19;
  const pts = def.stars.map(([u, v]) => [cx + u * sc, cy + v * sc]);
  const edges = def.edges.map(([a, b]) => `<line x1="${pts[a][0].toFixed(1)}" y1="${pts[a][1].toFixed(1)}" x2="${pts[b][0].toFixed(1)}" y2="${pts[b][1].toFixed(1)}" stroke="${st.color}" stroke-width="1.2" stroke-opacity="0.72" />`).join('');
  const dots = pts.map(([x, y], i) => {
    const h = horizons[i];
    const stInfo = h ? getHorizonCellStatus(rm[h.id]) : null;
    const r = stInfo?.completed ? 2.8 : stInfo?.filled ? 2.3 : h ? 1.8 : 1.1;
    const fill = stInfo?.filled || stInfo?.completed ? '#ffffff' : st.color;
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r}" fill="${fill}" opacity="${h ? '0.95' : '0.45'}" />`;
  }).join('');
  return `
    <svg class="cst-mini-svg" width="${size}" height="${size}" viewBox="0 0 56 56" aria-hidden="true">
      <circle cx="28" cy="28" r="22" fill="${st.color}" opacity="0.16" />
      ${edges}${dots}
    </svg>`;
}

let parallaxBound = false;
export function bindConstellationParallax(rootEl, isFxEnabled) {
  if (parallaxBound || !rootEl) return;
  parallaxBound = true;
  let rafId = 0;
  let lastStage = null;
  let nx = 0, ny = 0;

  rootEl.addEventListener('pointermove', (e) => {
    const stage = e.target.closest?.('.cst-stage');
    if (!stage || (typeof isFxEnabled === 'function' && !isFxEnabled())) return;
    const rect = stage.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    lastStage = stage;
    if (rafId) return;
    rafId = requestAnimationFrame(() => {
      rafId = 0;
      if (!lastStage) return;
      lastStage.style.setProperty('--cst-px', nx.toFixed(3));
      lastStage.style.setProperty('--cst-py', ny.toFixed(3));
    });
  }, { passive: true });

  rootEl.addEventListener('pointerout', (e) => {
    const stage = e.target.closest?.('.cst-stage');
    if (!stage || stage.contains(e.relatedTarget)) return;
    stage.style.setProperty('--cst-px', '0');
    stage.style.setProperty('--cst-py', '0');
  }, { passive: true });
}
