// Живий FX-рушій Оранжереї: аура частинок (іскри / спори / світлячки),
// стеження за курсором, політ здобичі в пащу, вибух частинок, спонтанні рухи та Web Audio «хрум/бульк».
import { mountGreenhouse3D, triggerGreenhouse3DFeed, unmountGreenhouse3D } from './greenhouse-3d.js';

const PLANT_THEMES = {
  crypto: { colors: ['#fbbf24', '#f59e0b', '#fde68a', '#d97706'], mode: 'sparks', count: 16 },
  study: { colors: ['#38bdf8', '#a855f7', '#67e8f9', '#c084fc'], mode: 'spores', count: 18 },
  life: { colors: ['#34d399', '#10b981', '#a3e635', '#bef264'], mode: 'fireflies', count: 16 }
};

const CALIBER_ICONS = { water: '💧', beetle: '🪲', goblin: '👺', orc: '👹' };
const CALIBER_BURST = {
  water: ['#38bdf8', '#7dd3fc', '#e0f2fe', '#0ea5e9'],
  beetle: ['#a3e635', '#84cc16', '#fde047', '#f59e0b'],
  goblin: ['#4ade80', '#fbbf24', '#f87171', '#fef08a'],
  orc: ['#f97316', '#ef4444', '#fbbf24', '#fde047']
};

const IDLE_WHISPERS = {
  crypto: ['Клац! Де мої монети?', 'Чую запах профіту…', 'Кинь крипто-задачу!'],
  study: ['Руни голодні до знань', '5 хв фокусу — і я росту', 'Смачна теорія…'],
  life: ['Мох сухий, полий мене!', 'Час розім’яти коріння', 'Де мій жук-переросток?']
};

const st = {
  rafId: 0,
  lastTs: 0,
  stages: new Map(), // plantId -> { el, canvas, ctx, w, h, ambient[], bursts[], tiltX, tiltY, targetX, targetY }
  idleTimer: 0,
  audioCtx: null
};

function getAudioCtx() {
  if (!st.audioCtx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (Ctx) st.audioCtx = new Ctx();
  }
  if (st.audioCtx && st.audioCtx.state === 'suspended') {
    st.audioCtx.resume().catch(() => {});
  }
  return st.audioCtx;
}

export function playGreenhouseSound(kind = 'chomp') {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (kind === 'water') {
      // Дзвінкий подвійний «бульк-крап» води
      [0, 0.09].forEach((offset, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        const base = i === 0 ? 340 : 480;
        osc.frequency.setValueAtTime(base, now + offset);
        osc.frequency.exponentialRampToValueAtTime(base * 2.1, now + offset + 0.085);
        gain.gain.setValueAtTime(0.001, now + offset);
        gain.gain.linearRampToValueAtTime(0.11, now + offset + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.11);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.12);
      });
      return;
    }

    // Соковитий «клац-хрум» щелеп (короткий бас-удар + хрусткий шум)
    const osc = ctx.createOscillator();
    const gOsc = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(kind === 'orc' ? 140 : 195, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.11);
    gOsc.gain.setValueAtTime(0.16, now);
    gOsc.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gOsc);
    gOsc.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);

    // Короткий хруст (фільтрований білий шум)
    const len = Math.floor(ctx.sampleRate * 0.07);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400, now + 0.02);
    const gN = ctx.createGain();
    gN.gain.setValueAtTime(0.09, now + 0.02);
    gN.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    noise.connect(filter);
    filter.connect(gN);
    gN.connect(ctx.destination);
    noise.start(now + 0.02);
  } catch (_) {}
}

function createAmbientParticle(w, h, theme) {
  const color = theme.colors[Math.floor(Math.random() * theme.colors.length)];
  return {
    x: Math.random() * w,
    y: h * (0.25 + Math.random() * 0.72),
    r: 1.4 + Math.random() * 2.4,
    vx: (Math.random() - 0.5) * 14,
    vy: theme.mode === 'sparks' ? -(14 + Math.random() * 24) : -(5 + Math.random() * 14),
    phase: Math.random() * Math.PI * 2,
    alpha: 0.25 + Math.random() * 0.65,
    color
  };
}

function resizeStageCanvas(entry) {
  const rect = entry.el.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = Math.max(120, Math.round(rect.width));
  const h = Math.max(120, Math.round(rect.height));
  if (entry.w === w && entry.h === h) return;
  entry.w = w;
  entry.h = h;
  entry.canvas.width = Math.round(w * dpr);
  entry.canvas.height = Math.round(h * dpr);
  entry.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function spawnBurst(entry, caliberId = 'goblin') {
  const colors = CALIBER_BURST[caliberId] || CALIBER_BURST.goblin;
  const cx = entry.w * 0.5;
  const cy = entry.h * 0.44;
  const count = caliberId === 'orc' ? 28 : caliberId === 'water' ? 22 : 18;
  for (let i = 0; i < count; i++) {
    const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
    const spd = 45 + Math.random() * 135;
    entry.bursts.push({
      x: cx + (Math.random() - 0.5) * 26,
      y: cy + (Math.random() - 0.5) * 22,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - (caliberId === 'water' ? 50 : 35),
      r: 2.2 + Math.random() * 3.2,
      life: 0.55 + Math.random() * 0.45,
      maxLife: 1.0,
      color: colors[i % colors.length],
      isDrop: caliberId === 'water'
    });
  }
}

function showFloatingTag(viewportEl, text) {
  if (!viewportEl || !text) return;
  const old = viewportEl.querySelector('.gh-pop-badge');
  if (old) old.remove();
  const badge = document.createElement('span');
  badge.className = 'gh-pop-badge';
  badge.textContent = text;
  viewportEl.appendChild(badge);
  setTimeout(() => badge.remove(), 1250);
}

export function playGreenhouseFeedFx(plantId, { caliber = 'goblin', text = '', silent = false } = {}) {
  const entry = st.stages.get(plantId);
  if (!entry || !entry.el.isConnected) return;
  const el = entry.el;
  const icon = CALIBER_ICONS[caliber] || '👺';
  triggerGreenhouse3DFeed(plantId, caliber);

  // 1. Запускаємо літаючу здобич по дузі прямо в пащу
  const prey = document.createElement('span');
  prey.className = `gh-flying-prey is-${caliber}`;
  prey.textContent = icon;
  el.appendChild(prey);

  // 2. У момент прильоту в пащу (~250ms) — ХРУМ + вибух частинок + звук + бейдж
  setTimeout(() => {
    prey.remove();
    if (!el.isConnected) return;
    const cls = caliber === 'water' ? 'is-watering' : 'is-chomping';
    el.classList.remove('is-chomping', 'is-watering', 'is-twitch');
    void el.offsetWidth;
    el.classList.add(cls);
    spawnBurst(entry, caliber);
    if (!silent) playGreenhouseSound(caliber === 'water' ? 'water' : caliber);
    if (text) showFloatingTag(el, text);
    setTimeout(() => el.classList.remove(cls), 760);
  }, 250);
}

function triggerSpontaneousLife() {
  if (document.hidden || !st.stages.size) return;
  const ids = Array.from(st.stages.keys()).filter((id) => st.stages.get(id)?.el?.isConnected);
  if (!ids.length) return;
  const pick = ids[Math.floor(Math.random() * ids.length)];
  const entry = st.stages.get(pick);
  if (!entry || entry.el.classList.contains('is-chomping') || entry.el.classList.contains('is-watering')) return;

  entry.el.classList.remove('is-twitch');
  void entry.el.offsetWidth;
  entry.el.classList.add('is-twitch');
  setTimeout(() => entry.el.classList.remove('is-twitch'), 650);

  // Іноді (~42%) рослина кидає коротку думку-хмарку
  if (Math.random() < 0.42) {
    const lines = IDLE_WHISPERS[pick] || IDLE_WHISPERS.life;
    showFloatingTag(entry.el, lines[Math.floor(Math.random() * lines.length)]);
  }
}

function tick(ts) {
  if (document.hidden || !st.stages.size) {
    st.rafId = 0;
    return;
  }
  const dt = Math.min(0.05, Math.max(0.008, (ts - (st.lastTs || ts)) / 1000));
  st.lastTs = ts;

  for (const [id, entry] of st.stages.entries()) {
    if (!entry.el.isConnected) {
      st.stages.delete(id);
      continue;
    }
    resizeStageCanvas(entry);
    const { ctx, w, h, theme } = entry;
    ctx.clearRect(0, 0, w, h);

    // Плавне стеження за курсором
    entry.tiltX += (entry.targetX - entry.tiltX) * Math.min(1, dt * 8);
    entry.tiltY += (entry.targetY - entry.tiltY) * Math.min(1, dt * 8);
    entry.el.style.setProperty('--gh-rx', `${(-entry.tiltY * 8).toFixed(2)}deg`);
    entry.el.style.setProperty('--gh-ry', `${(entry.tiltX * 11).toFixed(2)}deg`);
    entry.el.style.setProperty('--gh-tx', `${(entry.tiltX * 7).toFixed(2)}px`);
    entry.el.style.setProperty('--gh-ty', `${(entry.tiltY * 4).toFixed(2)}px`);

    // Атмосферні частинки (іскри / спори / світлячки)
    for (let i = 0; i < entry.ambient.length; i++) {
      const p = entry.ambient[i];
      p.phase += dt * 2.2;
      p.x += (p.vx + Math.sin(p.phase) * (theme.mode === 'spores' ? 16 : 9)) * dt;
      p.y += p.vy * dt;
      if (p.y < 10 || p.x < -10 || p.x > w + 10) {
        entry.ambient[i] = createAmbientParticle(w, h, theme);
        entry.ambient[i].y = h * (0.72 + Math.random() * 0.25);
        continue;
      }
      const pulse = 0.55 + 0.45 * Math.sin(p.phase * 1.4);
      ctx.globalAlpha = p.alpha * pulse;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Вибухові частинки годівлі / поливу
    for (let i = entry.bursts.length - 1; i >= 0; i--) {
      const b = entry.bursts[i];
      b.life -= dt;
      if (b.life <= 0) {
        entry.bursts.splice(i, 1);
        continue;
      }
      b.vy += 260 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      ctx.globalAlpha = Math.max(0, b.life / b.maxLife);
      ctx.fillStyle = b.color;
      ctx.beginPath();
      if (b.isDrop) {
        ctx.ellipse(b.x, b.y, b.r * 0.75, b.r * 1.35, 0, 0, Math.PI * 2);
      } else {
        ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  st.rafId = st.stages.size ? requestAnimationFrame(tick) : 0;
}

export function mountGreenhouseFx() {
  const viewports = document.querySelectorAll('.gh-stage-viewport[data-plant]');
  if (!viewports.length) {
    unmountGreenhouseFx();
    return;
  }
  const activeIds = new Set();

  viewports.forEach((el) => {
    const id = el.dataset.plant;
    const canvas = el.querySelector('.gh-fx-canvas');
    if (!id || !canvas) return;
    activeIds.add(id);

    const existing = st.stages.get(id);
    if (existing && existing.el === el) return;

    const ctx = canvas.getContext('2d');
    const theme = PLANT_THEMES[id] || PLANT_THEMES.life;
    const entry = {
      el, canvas, ctx, theme, w: 0, h: 0,
      ambient: [], bursts: [],
      tiltX: 0, tiltY: 0, targetX: 0, targetY: 0
    };
    resizeStageCanvas(entry);
    for (let i = 0; i < theme.count; i++) {
      entry.ambient.push(createAmbientParticle(entry.w, entry.h, theme));
    }

    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      entry.targetX = Math.max(-1, Math.min(1, ((e.clientX - r.left) / r.width) * 2 - 1));
      entry.targetY = Math.max(-1, Math.min(1, ((e.clientY - r.top) / r.height) * 2 - 1));
    });
    el.addEventListener('pointerleave', () => {
      entry.targetX = 0;
      entry.targetY = 0;
    });

    st.stages.set(id, entry);
    if (el.hasAttribute('data-has-3d')) mountGreenhouse3D(el, id);
  });

  for (const id of Array.from(st.stages.keys())) {
    if (!activeIds.has(id)) st.stages.delete(id);
  }

  if (!st.rafId && !document.hidden) {
    st.lastTs = performance.now();
    st.rafId = requestAnimationFrame(tick);
  }
  if (!st.idleTimer) {
    st.idleTimer = window.setInterval(triggerSpontaneousLife, 7500);
  }
}

export function unmountGreenhouseFx() {
  unmountGreenhouse3D();
  if (st.rafId) {
    cancelAnimationFrame(st.rafId);
    st.rafId = 0;
  }
  if (st.idleTimer) {
    clearInterval(st.idleTimer);
    st.idleTimer = 0;
  }
  st.stages.clear();
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && st.stages.size && !st.rafId) {
    st.lastTs = performance.now();
    st.rafId = requestAnimationFrame(tick);
  }
});
