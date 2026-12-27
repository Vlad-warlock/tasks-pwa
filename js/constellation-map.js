// Дані 8 унікальних 3D-сузірʼїв, небесні силуети, міні-емблеми та процедурний Web Audio космічний звук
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
  const filled = Boolean(cell?.vision || total > 0);
  const completed = total > 0 && done === total;
  const inProgress = total > 0 && done > 0 && done < total;
  const state = completed ? 'completed' : filled ? 'planned' : 'empty';
  return { total, done, filled, inProgress, completed, state };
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

export function rgbaColor(hex, alpha) {
  const h = String(hex || '#38bdf8').replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
}

let celestialCtx = null;
let noiseBuf = null;

function getNoiseBuffer(ac) {
  if (noiseBuf && noiseBuf.sampleRate === ac.sampleRate) return noiseBuf;
  const len = Math.floor(ac.sampleRate * 0.7);
  const buf = ac.createBuffer(1, len, ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  noiseBuf = buf;
  return buf;
}

export function playCelestialChime(kind = 'star', enabled = false) {
  if (!enabled || typeof window === 'undefined') return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  try {
    if (!celestialCtx) celestialCtx = new AC();
    if (celestialCtx.state === 'suspended') celestialCtx.resume().catch(() => {});
    const ac = celestialCtx;
    const t0 = ac.currentTime;

    const playTone = (freq, start, dur, peak, type = 'sine') => {
      const osc = ac.createOscillator();
      const gain = ac.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peak, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
      osc.connect(gain);
      gain.connect(ac.destination);
      osc.start(start);
      osc.stop(start + dur + 0.03);
    };

    const playWhoosh = (dur, fStart, fPeak, fEnd, peak) => {
      const src = ac.createBufferSource();
      src.buffer = getNoiseBuffer(ac);
      const filter = ac.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.setValueAtTime(1.6, t0);
      filter.frequency.setValueAtTime(fStart, t0);
      filter.frequency.exponentialRampToValueAtTime(fPeak, t0 + dur * 0.42);
      filter.frequency.exponentialRampToValueAtTime(fEnd, t0 + dur);
      const gain = ac.createGain();
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.exponentialRampToValueAtTime(peak, t0 + dur * 0.28);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ac.destination);
      src.start(t0);
      src.stop(t0 + dur + 0.04);
    };

    if (kind === 'glide') {
      playWhoosh(0.42, 220, 740, 260, 0.045);
      playTone(220, t0 + 0.04, 0.38, 0.015, 'triangle');
    } else if (kind === 'zoom') {
      playWhoosh(0.56, 180, 1100, 320, 0.055);
      playTone(164.81, t0 + 0.03, 0.55, 0.022, 'triangle');
      playTone(329.63, t0 + 0.09, 0.62, 0.016, 'sine');
    } else if (kind === 'supernova') {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => playTone(f, t0 + idx * 0.055, 0.85, 0.024, 'sine'));
    } else {
      playTone(659.25, t0, 0.38, 0.022, 'sine');
      playTone(1318.51, t0 + 0.025, 0.44, 0.011, 'sine');
    }
  } catch (_) {}
}
