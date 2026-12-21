import { escapeHtml, getTodayLocal, isTaskOverdue } from './utils.js';
import { createAiStickyNote, spawnBotSparks } from './ai-companion.js';

export const BOT_SKIN_SPRITES = {
  byte: {
    idle: './icons/bots/bot-idle.png',
    compose: './icons/bots/bot-idle.png',
    happy: './icons/bots/bot-happy.png',
    recording: './icons/bots/bot-happy.png',
    shock: './icons/bots/bot-shock.png',
    sus: './icons/bots/bot-sus.png',
    processing: './icons/bots/bot-sus.png',
    cool: './icons/bots/bot-cool.png',
    review: './icons/bots/bot-cool.png',
    cringe: './icons/bots/bot-cringe.png',
    error: './icons/bots/bot-cringe.png'
  },
  cat: './icons/bots/bot-cat.png',
  goose: './icons/bots/bot-goose.png',
  ghost: './icons/bots/bot-ghost.png'
};

export function getBotSpriteSrc(skin = 'svg', mood = 'idle') {
  const entry = BOT_SKIN_SPRITES[skin];
  if (!entry) return '';
  if (typeof entry === 'string') return entry;
  return entry[mood] || entry.idle;
}

const ROAM_SVG = `
  <svg class="roam-bot-svg" viewBox="0 0 96 96" width="54" height="54" aria-hidden="true">
    <line x1="48" y1="20" x2="48" y2="10" stroke="#7dd3fc" stroke-width="3" stroke-linecap="round"/>
    <circle cx="48" cy="8" r="4.5" fill="#38bdf8"/>
    <rect x="11" y="42" width="7" height="18" rx="3.5" fill="#253246" stroke="#384b68" stroke-width="1.5"/>
    <rect x="78" y="42" width="7" height="18" rx="3.5" fill="#253246" stroke="#384b68" stroke-width="1.5"/>
    <rect x="18" y="20" width="60" height="58" rx="16" fill="#161f2d" stroke="#384b68" stroke-width="2.2"/>
    <rect x="25" y="30" width="46" height="36" rx="10" fill="#0c1018" stroke="#253246" stroke-width="1.5"/>
    <rect x="34" y="39" width="8" height="10" rx="4" fill="#38bdf8"/>
    <rect x="54" y="39" width="8" height="10" rx="4" fill="#38bdf8"/>
    <rect x="36" y="55" width="24" height="4" rx="2" fill="#3b82f6"/>
  </svg>`;

let appCtx = null;
let roamEl = null;
let bodyEl = null;
let imgEl = null;
let svgWrapEl = null;
let bubbleEl = null;
let parkBtnEl = null;
let currentSkin = 'svg';
let enabled = true;
let currentMood = 'idle';
const PARK_STORAGE_KEY = 'tasks_pwa_bot_roam_parked';
let isParked = true;
try { isParked = localStorage.getItem(PARK_STORAGE_KEY) !== '0'; } catch (_) {}

function saveParkedPref(val) {
  try { localStorage.setItem(PARK_STORAGE_KEY, val ? '1' : '0'); } catch (_) {}
}
let isDragging = false;
let dragMoved = false;
let shakeScore = 0;
let dragOffset = { x: 0, y: 0 };
let lastDragPos = { x: 0, y: 0 };
let pos = { x: 0, y: 0 };
let mouse = { x: 0, y: 0, seen: false };
let flight = null;
let rafId = 0;
let lastTrailAt = 0;
let bubbleTimer = null;
let moodTimer = null;
let anticTimer = null;
let codingUntil = 0;
let activeAntic = false;
let anticSubTimers = [];

const isDesktop = () => window.innerWidth > 960 && !window.matchMedia?.('(pointer: coarse)').matches;
const isAnyModalOpen = () => ['taskModal', 'settingsModal', 'voiceModal', 'filterModal']
  .some((id) => { const el = document.getElementById(id); return el && !el.hidden; });

function clampPoint(x, y) {
  return {
    x: Math.max(38, Math.min(window.innerWidth - 38, x)),
    y: Math.max(66, Math.min(window.innerHeight - 54, y))
  };
}

function getDockPoint() {
  const btn = document.getElementById('btnVoice');
  if (!btn) return clampPoint(window.innerWidth - 96, window.innerHeight - 40);
  const r = btn.getBoundingClientRect();
  if (!r.width || !r.height) return clampPoint(window.innerWidth - 96, window.innerHeight - 40);
  return clampPoint(r.left + r.width / 2, r.top + r.height / 2 - 4);
}

function spawnBitTrail(x, y) {
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
  const el = document.createElement('span');
  el.className = 'roam-bit-trail';
  el.textContent = Math.random() > 0.5 ? '1' : '0';
  el.style.left = `${(x + (Math.random() - 0.5) * 14).toFixed(1)}px`;
  el.style.top = `${(y + 16 + (Math.random() - 0.5) * 10).toFixed(1)}px`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 850);
}

function syncVisualSkin() {
  if (!roamEl) return;
  const src = getBotSpriteSrc(currentSkin, currentMood);
  const useImg = Boolean(src);
  if (imgEl) {
    imgEl.hidden = !useImg;
    if (useImg) imgEl.src = src;
  }
  if (svgWrapEl) svgWrapEl.hidden = useImg;
  roamEl.dataset.skin = currentSkin;
}

function setMood(mood, holdMs = 3000) {
  currentMood = mood || 'idle';
  clearTimeout(moodTimer);
  syncVisualSkin();
  if (currentMood !== 'idle' && holdMs > 0) {
    moodTimer = setTimeout(() => {
      currentMood = 'idle';
      syncVisualSkin();
    }, holdMs);
  }
}

export function roamBotSay(text, { mood = null, duration = 4200 } = {}) {
  if (!roamEl || !bubbleEl || !enabled || !isDesktop()) return;
  if (mood) setMood(mood, duration);
  bubbleEl.textContent = String(text || '').trim();
  bubbleEl.classList.remove('align-left', 'align-right', 'align-below');
  if (pos.x < 150) bubbleEl.classList.add('align-left');
  else if (pos.x > window.innerWidth - 180) bubbleEl.classList.add('align-right');
  if (pos.y < 130) bubbleEl.classList.add('align-below');
  bubbleEl.classList.add('is-visible');
  clearTimeout(bubbleTimer);
  if (duration > 0) {
    bubbleTimer = setTimeout(() => bubbleEl?.classList.remove('is-visible'), duration);
  }
}

function flyCurveTo(tx, ty, { duration = 880, trail = false } = {}) {
  const dest = clampPoint(tx, ty);
  const dx = dest.x - pos.x;
  const dy = dest.y - pos.y;
  const dist = Math.hypot(dx, dy);
  const arcSign = Math.random() > 0.5 ? 1 : -1;
  const arc = Math.min(115, dist * 0.28) * arcSign;
  const nx = dist > 1 ? -dy / dist : 0;
  const ny = dist > 1 ? dx / dist : 0;

  flight = {
    sx: pos.x, sy: pos.y,
    cx: (pos.x + dest.x) / 2 + nx * arc,
    cy: (pos.y + dest.y) / 2 + ny * arc,
    ex: dest.x, ey: dest.y,
    start: performance.now(),
    duration: Math.max(300, duration),
    trail
  };
}

function cancelAntic() {
  anticSubTimers.forEach((id) => clearTimeout(id));
  anticSubTimers = [];
  activeAntic = false;
}

export function flyBotToDock(parked = false) {
  if (isDragging) return;
  cancelAntic();
  isParked = Boolean(parked);
  saveParkedPref(isParked);
  roamEl?.classList.toggle('is-parked', isParked);
  if (parkBtnEl) {
    parkBtnEl.textContent = isParked ? '⚡' : '💤';
    parkBtnEl.title = isParked ? 'Відпустити бота літати' : 'Припаркувати на базі';
  }
  const pt = getDockPoint();
  if (Math.hypot(pos.x - pt.x, pos.y - pt.y) > 12) {
    flyCurveTo(pt.x, pt.y, { duration: 720, trail: false });
  }
}

function pickUsefulReminder() {
  const state = appCtx?.state;
  if (!state) return null;
  const nowInfo = getTodayLocal();
  const tasks = Array.isArray(state.tasks) ? state.tasks : [];
  const overdue = tasks.filter((t) => !t.done && isTaskOverdue(t, nowInfo));
  if (overdue.length) {
    const t = overdue[Math.floor(Math.random() * overdue.length)];
    return { badge: '🔥 ПРОСТРОЧЕНО', title: t.sphere || 'Дедлайн', body: `${t.task}${t.deadline ? ` (${t.deadline})` : ''}` };
  }
  const todayTasks = tasks.filter((t) => !t.done && t.deadline === nowInfo.date);
  if (todayTasks.length) {
    const t = todayTasks[Math.floor(Math.random() * todayTasks.length)];
    return { badge: '⏰ СЬОГОДНІ', title: t.sphere || 'План дня', body: `${t.task}${t.time ? ` о ${t.time}` : ''}` };
  }
  const dayFocus = state.journal?.entries?.[nowInfo.date]?.focus;
  if (dayFocus) return { badge: '🎯 ФОКУС ДНЯ', title: 'Нагадування', body: dayFocus };
  return null;
}

function runPeriodicAntic() {
  if (!enabled || !isDesktop() || isParked || isDragging || activeAntic || isAnyModalOpen() || performance.now() < codingUntil) return;
  const reminder = pickUsefulReminder();
  if (reminder && document.querySelectorAll('.ai-sticky-note').length < 3 && Math.random() < 0.65) {
    activeAntic = true;
    const fromRight = Math.random() > 0.5;
    const edgeX = fromRight ? window.innerWidth - 42 : 42;
    const edgeY = 110 + Math.random() * Math.max(100, window.innerHeight - 280);
    const dropX = fromRight ? window.innerWidth - 280 - Math.random() * 110 : 70 + Math.random() * 110;
    const dropY = 100 + Math.random() * Math.max(100, window.innerHeight - 280);

    setMood('sus', 3200);
    flyCurveTo(edgeX, edgeY, { duration: 760, trail: false });
    anticSubTimers.push(setTimeout(() => {
      if (!activeAntic) return;
      setMood('cool', 2600);
      flyCurveTo(dropX + 110, dropY + 20, { duration: 960, trail: true });
      anticSubTimers.push(setTimeout(() => {
        if (!activeAntic) return;
        createAiStickyNote({ badge: reminder.badge, title: reminder.title, body: reminder.body, x: dropX, y: dropY });
        roamBotSay('Приніс нагадування з дошки! Можеш відсунути або закрити ✕', { mood: 'happy', duration: 4200 });
        activeAntic = false;
      }, 980));
    }, 800));
    return;
  }

  activeAntic = true;
  const tx = 80 + Math.random() * Math.max(140, window.innerWidth - 180);
  const ty = 95 + Math.random() * Math.max(120, window.innerHeight - 220);
  setMood('happy', 1800);
  flyCurveTo(tx, ty, { duration: 920, trail: true });
  anticSubTimers.push(setTimeout(() => { activeAntic = false; }, 960));
}

function scheduleNextAntic() {
  clearTimeout(anticTimer);
  anticTimer = setTimeout(() => {
    runPeriodicAntic();
    scheduleNextAntic();
  }, 45000 + Math.random() * 25000);
}

const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

function animate(now) {
  if (roamEl && enabled && isDesktop() && !isDragging) {
    let tilt = 0;
    if (flight) {
      const rawT = Math.min(1, (now - flight.start) / flight.duration);
      const t = easeInOutCubic(rawT);
      const inv = 1 - t;
      const nx = inv * inv * flight.sx + 2 * inv * t * flight.cx + t * t * flight.ex;
      const ny = inv * inv * flight.sy + 2 * inv * t * flight.cy + t * t * flight.ey;
      tilt = Math.max(-18, Math.min(18, (nx - pos.x) * 2));
      pos.x = nx;
      pos.y = ny;
      if (flight.trail && now - lastTrailAt > 58) {
        lastTrailAt = now;
        spawnBitTrail(pos.x, pos.y);
      }
      if (rawT >= 1) flight = null;
    } else if (!isParked && mouse.seen) {
      tilt = Math.max(-7, Math.min(7, (mouse.x - pos.x) * 0.015));
    }

    const bob = isParked ? 0 : Math.sin(now * 0.0032) * 3.5;
    roamEl.style.transform = `translate3d(${(pos.x - 30).toFixed(1)}px, ${(pos.y + bob - 30).toFixed(1)}px, 0)`;
    if (bodyEl) bodyEl.style.transform = `rotate(${tilt.toFixed(1)}deg)`;
  }
  rafId = requestAnimationFrame(animate);
}

export function applyBotSettings(prefs = {}) {
  currentSkin = BOT_SKIN_SPRITES[prefs.botSkin] ? prefs.botSkin : 'svg';
  enabled = prefs.botCompanion !== false;
  syncVisualSkin();
  const visible = enabled && isDesktop();
  if (roamEl) roamEl.hidden = !visible;
  document.getElementById('btnVoice')?.classList.toggle('is-bot-dock', visible);
  if (!visible) cancelAntic();
}

export function initBotRoam(ctx) {
  appCtx = ctx;
  if (roamEl) return;

  const el = document.createElement('div');
  el.id = 'roamBot';
  el.className = 'roam-bot';
  el.innerHTML = `
    <div class="roam-bot-bubble" id="roamBotBubble"></div>
    <button type="button" class="roam-park-btn" id="roamParkBtn" title="Тихий режим на базі">💤</button>
    <div class="roam-bot-body">
      <div class="roam-bot-svg-wrap">${ROAM_SVG}</div>
      <img class="roam-bot-img" alt="ШІ-компаньйон" hidden>
    </div>`;
  document.body.appendChild(el);

  roamEl = el;
  bodyEl = el.querySelector('.roam-bot-body');
  imgEl = el.querySelector('.roam-bot-img');
  svgWrapEl = el.querySelector('.roam-bot-svg-wrap');
  bubbleEl = el.querySelector('#roamBotBubble');
  parkBtnEl = el.querySelector('#roamParkBtn');

  pos = getDockPoint();
  el.classList.toggle('is-parked', isParked);
  parkBtnEl.textContent = isParked ? '⚡' : '💤';
  parkBtnEl.title = isParked ? 'Відпустити бота літати' : 'Припаркувати на базі';
  applyBotSettings(ctx.state.prefs);

  const dockBtn = document.getElementById('btnVoice');
  dockBtn?.addEventListener('click', (e) => {
    if (!enabled || !isDesktop()) return;
    const d = getDockPoint();
    if (Math.hypot(pos.x - d.x, pos.y - d.y) > 42) {
      e.stopImmediatePropagation();
      flyBotToDock(false);
      roamBotSay('Повернувся на док-базу ⚡', { mood: 'happy', duration: 2200 });
    } else if (isParked) {
      isParked = false;
      saveParkedPref(false);
      roamEl.classList.remove('is-parked');
      parkBtnEl.textContent = '💤';
      parkBtnEl.title = 'Припаркувати на базі';
    }
  }, true);

  parkBtnEl.addEventListener('click', (e) => {
    e.stopPropagation();
    const nextPark = !isParked;
    flyBotToDock(nextPark);
    roamBotSay(nextPark ? 'Паркуюсь на базі, тихий режим 🔋' : 'Повертаюсь у політ! ⚡', { mood: 'happy', duration: 2800 });
  });

  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const nextPark = !isParked;
    flyBotToDock(nextPark);
    roamBotSay(nextPark ? 'На базі, тихий режим 🔋' : 'Знову на звʼязку! ⚡', { mood: 'happy', duration: 2600 });
  });

  el.addEventListener('pointerdown', (e) => {
    if (e.target.closest('.roam-park-btn') || e.button === 2) return;
    cancelAntic();
    isDragging = true;
    isParked = false;
    saveParkedPref(false);
    el.classList.remove('is-parked');
    if (parkBtnEl) {
      parkBtnEl.textContent = '💤';
      parkBtnEl.title = 'Припаркувати на базі';
    }
    flight = null;
    dragMoved = false;
    shakeScore = 0;
    dragOffset.x = e.clientX - pos.x;
    dragOffset.y = e.clientY - pos.y;
    lastDragPos = { x: e.clientX, y: e.clientY };
    el.classList.add('is-dragging');
    el.setPointerCapture?.(e.pointerId);
    setMood('shock', 2400);
  });

  el.addEventListener('pointermove', (e) => {
    if (!isDragging) return;
    const step = Math.hypot(e.clientX - lastDragPos.x, e.clientY - lastDragPos.y);
    if (step > 4) dragMoved = true;
    shakeScore += step;
    lastDragPos = { x: e.clientX, y: e.clientY };
    pos = clampPoint(e.clientX - dragOffset.x, e.clientY - dragOffset.y);
    el.style.transform = `translate3d(${(pos.x - 30).toFixed(1)}px, ${(pos.y - 30).toFixed(1)}px, 0)`;
    if (bodyEl) bodyEl.style.transform = 'scale(1.08)';
    if (shakeScore > 240 && currentMood !== 'cringe') {
      setMood('cringe', 2600);
      roamBotSay('Ей, не труси так! Мікросхеми повилітають 😵', { mood: 'cringe', duration: 2800 });
    }
  });

  const endDrag = () => {
    if (!isDragging) return;
    isDragging = false;
    el.classList.remove('is-dragging');
    if (bodyEl) bodyEl.style.transform = '';
    if (dragMoved) {
      spawnBotSparks(pos.x, pos.y, '#f59e0b', 12);
      if (shakeScore <= 240) roamBotSay('О, нове місце огляду!', { mood: 'cool', duration: 2600 });
    } else {
      spawnBotSparks(pos.x, pos.y, '#38bdf8', 10);
      window.dispatchEvent(new CustomEvent('ai-open-assistant'));
    }
  };
  el.addEventListener('pointerup', endDrag);
  el.addEventListener('pointercancel', endDrag);

  document.addEventListener('pointermove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; mouse.seen = true; }, { passive: true });
  document.addEventListener('focusin', (e) => {
    if (!enabled || !isDesktop()) return;
    if (e.target?.matches?.('input, textarea, select')) {
      codingUntil = performance.now() + 8000;
      if (!isParked) flyBotToDock(false);
    }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && activeAntic) flyBotToDock(false); });
  window.addEventListener('resize', () => {
    applyBotSettings(appCtx?.state?.prefs || {});
    if (isDesktop() && enabled) pos = isParked ? getDockPoint() : clampPoint(pos.x, pos.y);
  });

  scheduleNextAntic();
  if (!rafId) rafId = requestAnimationFrame(animate);
}
