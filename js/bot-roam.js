import { escapeHtml, getTodayLocal, isTaskOverdue } from './utils.js';
import { spawnBotSparks } from './ai-companion.js';
import { startFocusTimer } from './timers-dock.js';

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

export function collectRadarData(state, nowInfo = getTodayLocal()) {
  const tasks = Array.isArray(state?.tasks) ? state.tasks : [];
  const overdue = [];
  const today = [];
  const focus = [];

  for (const t of tasks) {
    if (!t || t.done) continue;
    if (isTaskOverdue(t, nowInfo)) overdue.push(t);
    else if (t.deadline === nowInfo.date) today.push(t);
    else if (t.status === 'Фокус') focus.push(t);
  }

  const sortByTime = (a, b) => String(a.time || '99:99').localeCompare(String(b.time || '99:99'));
  overdue.sort((a, b) => String(a.deadline || '').localeCompare(String(b.deadline || '')) || sortByTime(a, b));
  today.sort(sortByTime);

  const activeHabits = (state?.journal?.habits || []).filter((h) => h && h.active !== false);
  const doneIds = new Set(state?.journal?.entries?.[nowInfo.date]?.doneHabits || []);
  const habitsDone = activeHabits.filter((h) => doneIds.has(h.id)).length;
  const habitsTotal = activeHabits.length;

  return {
    overdue,
    today,
    focus,
    urgentCount: overdue.length + today.length,
    totalCount: overdue.length + today.length + focus.length,
    habitsDone,
    habitsTotal,
    habitsLeft: Math.max(0, habitsTotal - habitsDone)
  };
}

let appCtx = null;
let popoverEl = null;
let currentSkin = 'svg';
let reactionsEnabled = true;
let tempMood = null;
let moodTimer = null;
let radarOpen = false;
let focusObserver = null;

function isFocusSprintActive() {
  return typeof document !== 'undefined' && document.body?.dataset?.focusSprint === '1';
}

function getEffectiveMood() {
  if (tempMood) return tempMood;
  if (isFocusSprintActive()) return 'cool';
  const btn = document.getElementById('btnVoice');
  if (btn?.classList.contains('has-urgent') && document.getElementById('voiceFabBadge')?.classList.contains('is-danger')) {
    return 'sus';
  }
  return 'idle';
}

function syncDockVisual() {
  const btn = document.getElementById('btnVoice');
  const img = document.getElementById('voiceFabImg');
  if (!btn) return;
  const mood = getEffectiveMood();
  const src = getBotSpriteSrc(currentSkin, mood);
  const useImg = Boolean(src && img);
  btn.classList.toggle('has-skin-img', useImg);
  btn.classList.toggle('is-focus-sprint', isFocusSprintActive());
  btn.dataset.botSkin = currentSkin;
  btn.dataset.botMood = mood;
  if (img) {
    img.hidden = !useImg;
    if (useImg) img.src = src;
  }
}

export function pulseBotMood(mood = 'happy', withSparks = true) {
  if (!reactionsEnabled) return;
  tempMood = mood || 'happy';
  clearTimeout(moodTimer);
  syncDockVisual();
  if (withSparks) {
    const btn = document.getElementById('btnVoice');
    if (btn) {
      const r = btn.getBoundingClientRect();
      if (r.width && r.height) {
        const color = mood === 'happy' ? '#34d399' : '#38bdf8';
        spawnBotSparks(r.left + r.width / 2, r.top + r.height / 2, color, 8);
      }
    }
  }
  moodTimer = setTimeout(() => {
    tempMood = null;
    syncDockVisual();
  }, 2400);
}

export function applyBotSettings(prefs = {}) {
  currentSkin = BOT_SKIN_SPRITES[prefs.botSkin] ? prefs.botSkin : 'svg';
  reactionsEnabled = prefs.botCompanion !== false;
  if (!reactionsEnabled) {
    clearTimeout(moodTimer);
    tempMood = null;
  }
  syncDockVisual();
}

export function isBotRadarOpen() {
  return Boolean(radarOpen && popoverEl && !popoverEl.hidden);
}

export function closeBotRadar() {
  radarOpen = false;
  if (popoverEl) popoverEl.hidden = true;
  document.getElementById('voiceFabBadge')?.setAttribute('aria-expanded', 'false');
}

function renderRadarSection(title, toneClass, items) {
  if (!items.length) return '';
  const rows = items.slice(0, 6).map((t) => {
    const metaParts = [];
    if (t.sphere) metaParts.push(t.sphere);
    if (toneClass === 'is-overdue' && t.deadline) metaParts.push(t.deadline);
    else if (t.time) metaParts.push(t.time);
    return `
      <div class="radar-item ${toneClass}" data-row="${Number(t.row)}">
        <button type="button" class="radar-check" data-radar-act="done" data-row="${Number(t.row)}" aria-label="Позначити виконаною" title="Виконати">✓</button>
        <button type="button" class="radar-main" data-radar-act="open" data-row="${Number(t.row)}">
          <span class="radar-task-name">${escapeHtml(t.task || '')}</span>
          ${metaParts.length ? `<span class="radar-task-meta">${escapeHtml(metaParts.join(' · '))}</span>` : ''}
        </button>
        <button type="button" class="radar-timer-btn" data-radar-act="timer" data-row="${Number(t.row)}" aria-label="Запустити фокус-таймер 25 хв" title="Фокус-таймер 25 хв">⏱</button>
      </div>`;
  }).join('');
  const extra = items.length > 6 ? `<div class="radar-more">І ще ${items.length - 6}</div>` : '';
  return `
    <div class="radar-section">
      <div class="radar-section-head ${toneClass}"><span>${escapeHtml(title)}</span><span>${items.length}</span></div>
      ${rows}${extra}
    </div>`;
}

export function refreshBotRadar(state = appCtx?.state) {
  syncDockVisual();
  if (!popoverEl || !radarOpen || !state) return;
  const data = collectRadarData(state);
  const bodyHtml = data.totalCount
    ? `${renderRadarSection('Прострочені', 'is-overdue', data.overdue)}${renderRadarSection('Сьогодні', 'is-today', data.today)}${renderRadarSection('У фокусі', 'is-focus', data.focus)}`
    : '<div class="radar-empty">Термінових задач немає. Можна рухатись за планом.</div>';

  const habitsLabel = data.habitsTotal > 0
    ? (data.habitsLeft > 0 ? `Звички: ${data.habitsDone}/${data.habitsTotal} (лишилось ${data.habitsLeft})` : `Звички: ${data.habitsDone}/${data.habitsTotal} ✓`)
    : 'Щоденник дня';

  popoverEl.innerHTML = `
    <div class="radar-head">
      <div class="radar-title-wrap">
        <strong class="radar-title">Радар задач</strong>
        <span class="radar-count">${data.totalCount}</span>
      </div>
      <button type="button" class="radar-close" data-radar-act="close" aria-label="Закрити">&times;</button>
    </div>
    <div class="radar-body">${bodyHtml}</div>
    <div class="radar-foot">
      <button type="button" class="radar-foot-link" data-radar-act="open-day">${escapeHtml(habitsLabel)}</button>
      <button type="button" class="radar-foot-ai" data-radar-act="open-ai">ШІ-Асистент</button>
    </div>`;
}

function toggleBotRadar() {
  if (!popoverEl) return;
  radarOpen = !radarOpen;
  popoverEl.hidden = !radarOpen;
  document.getElementById('voiceFabBadge')?.setAttribute('aria-expanded', String(radarOpen));
  if (radarOpen) refreshBotRadar();
}

export function initBotRoam(ctx) {
  appCtx = ctx;
  if (popoverEl) return;

  const pop = document.createElement('section');
  pop.id = 'botRadarPopover';
  pop.className = 'bot-radar-popover';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-label', 'Радар термінових задач');
  pop.hidden = true;
  document.body.appendChild(pop);
  popoverEl = pop;

  applyBotSettings(ctx?.state?.prefs || {});

  const btnVoice = document.getElementById('btnVoice');
  const badge = document.getElementById('voiceFabBadge');

  badge?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggleBotRadar();
  });
  badge?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      toggleBotRadar();
    }
  });
  btnVoice?.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    toggleBotRadar();
  });

  pop.addEventListener('click', (e) => {
    const actEl = e.target.closest('[data-radar-act]');
    if (!actEl) return;
    const act = actEl.dataset.radarAct;
    const row = Number(actEl.dataset.row);
    if (act === 'close') {
      closeBotRadar();
    } else if (act === 'done' && Number.isFinite(row)) {
      appCtx?.toggleTaskDone?.(row);
      refreshBotRadar();
    } else if (act === 'open' && Number.isFinite(row)) {
      const task = appCtx?.state?.tasks?.find((t) => Number(t.row) === row);
      closeBotRadar();
      if (task) appCtx?.openTask?.(task);
    } else if (act === 'timer' && Number.isFinite(row)) {
      const task = appCtx?.state?.tasks?.find((t) => Number(t.row) === row);
      if (task) {
        startFocusTimer(25, task.task);
        pulseBotMood('cool', true);
        closeBotRadar();
      }
    } else if (act === 'open-day') {
      closeBotRadar();
      appCtx?.switchView?.('day');
    } else if (act === 'open-ai') {
      closeBotRadar();
      appCtx?.openAiAssistant?.();
    }
  });

  document.addEventListener('pointerdown', (e) => {
    if (!radarOpen || !popoverEl) return;
    if (popoverEl.contains(e.target) || e.target.closest('#voiceFabBadge')) return;
    closeBotRadar();
  });

  if (typeof MutationObserver !== 'undefined' && document.body) {
    focusObserver = new MutationObserver(() => syncDockVisual());
    focusObserver.observe(document.body, { attributes: true, attributeFilter: ['data-focus-sprint'] });
  }
}
