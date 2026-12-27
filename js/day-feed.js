// Жива стрічка «День / Сьогодні»: Найближча подія, Терміни (7 днів із чекбоксом) та Швидкий запис у щоденник
import { MONTHS_SHORT, STORAGE_JOURNAL, escapeHtml, saveJson, shiftDateStr, getTodayLocal } from './utils.js';
import { enqueueOfflineOrSend } from './api.js';
import { audioFx, haptic } from './fx.js';
import { updateDayEntryFields } from './journal-store.js';

const WEEKDAYS_UK = ['нд', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

function dateDiffDays(fromStr, toStr) {
  if (!fromStr || !toStr) return 999;
  const a = new Date(`${fromStr}T00:00:00`);
  const b = new Date(`${toStr}T00:00:00`);
  return Math.round((b - a) / 86400000);
}

function formatDayBadge(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return { dayNum: String(d || ''), wd: WEEKDAYS_UK[dt.getDay()] || '', month: MONTHS_SHORT[(m || 1) - 1] || '' };
}

function formatGroupLabel(dateStr, todayStr) {
  if (dateStr < todayStr) return { text: 'Прострочені', cls: 'is-overdue' };
  const diff = dateDiffDays(todayStr, dateStr);
  const b = formatDayBadge(dateStr);
  if (diff === 0) return { text: `Сьогодні · ${b.dayNum} ${b.wd}`, cls: 'is-today' };
  if (diff === 1) return { text: `Завтра · ${b.dayNum} ${b.wd}`, cls: '' };
  return { text: `${b.dayNum} ${b.month}, ${b.wd}`, cls: '' };
}

export function renderNextEventCard(state, nowInfo) {
  const upcoming = (state.tasks || [])
    .filter((t) => !t.done && t.deadline && t.time && t.deadline >= nowInfo.date)
    .filter((t) => t.deadline > nowInfo.date || t.time >= (nowInfo.time || '00:00'))
    .sort((a, b) => `${a.deadline} ${a.time}`.localeCompare(`${b.deadline} ${b.time}`));

  const ev = upcoming[0];
  if (!ev) return '';

  const diff = dateDiffDays(nowInfo.date, ev.deadline);
  const b = formatDayBadge(ev.deadline);
  const whenPrefix = diff === 0 ? 'Сьогодні' : diff === 1 ? 'Завтра' : `Через ${diff} дн`;

  return `
    <button type="button" class="day-next-event" data-action="open-task" data-row="${ev.row}">
      <span class="dne-date">
        <strong>${escapeHtml(b.dayNum)}</strong>
        <span>${escapeHtml(b.wd)}</span>
      </span>
      <span class="dne-body">
        <span class="dne-title">${escapeHtml(ev.task)}</span>
        <span class="dne-when">${escapeHtml(whenPrefix)}, ${escapeHtml(ev.time)} · ${escapeHtml(ev.sphere)}</span>
      </span>
    </button>`;
}

export function renderUpcomingDeadlinesCard(state, dateStr, nowInfo) {
  const horizon = shiftDateStr(nowInfo.date, 7);
  const all = (state.tasks || [])
    .filter((t) => !t.done && t.deadline && t.deadline <= horizon)
    .sort((a, b) => `${a.deadline} ${a.time || '99:99'}`.localeCompare(`${b.deadline} ${b.time || '99:99'}`) || a.row - b.row);

  if (!all.length) return '';

  const expanded = Boolean(state.dayDeadlinesExpanded);
  const shown = expanded ? all : all.slice(0, 8);
  const groups = new Map();
  for (const t of shown) {
    const key = t.deadline < nowInfo.date ? '__overdue__' : t.deadline;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }

  const toggleBtn = all.length > 8
    ? `<button type="button" class="pill-btn" data-action="deadlines-toggle-all">${expanded ? 'Згорнути' : `Усі ${all.length}`}</button>`
    : '';

  const groupsHtml = [...groups.entries()].map(([key, items]) => {
    const lbl = key === '__overdue__'
      ? { text: 'Прострочені', cls: 'is-overdue' }
      : formatGroupLabel(key, nowInfo.date);

    const rowsHtml = items.map((t) => `
      <div class="dl-row${t.deadline < nowInfo.date ? ' is-overdue' : ''}">
        <button type="button" class="dl-check" data-action="feed-toggle-done" data-row="${t.row}" aria-label="Позначити «${escapeHtml(t.task)}» виконаною"></button>
        <button type="button" class="dl-main" data-action="open-task" data-row="${t.row}">
          <span class="dl-title">${escapeHtml(t.task)}</span>
          <span class="dl-meta">
            ${t.time ? `<span class="dl-time">${escapeHtml(t.time)}</span>` : ''}
            <span class="dl-sphere-dot" data-sphere="${escapeHtml(t.sphere)}" title="${escapeHtml(t.sphere)}"></span>
          </span>
        </button>
      </div>`).join('');

    return `
      <div class="dl-group">
        <div class="dl-group-label ${lbl.cls}">${escapeHtml(lbl.text)}</div>
        <div class="dl-group-list">${rowsHtml}</div>
      </div>`;
  }).join('');

  return `
    <section class="day-card day-deadlines-card">
      <div class="day-card-head">
        <h3 class="day-card-title">Терміни <span class="tab-badge">${all.length}</span></h3>
        ${toggleBtn}
      </div>
      <div class="dl-groups">${groupsHtml}</div>
    </section>`;
}

function renderQuickNoteInner(entry, dateStr) {
  const lines = String(entry?.note || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const lastLine = lines.length ? lines[lines.length - 1] : '';

  return `
    <form class="day-quick-note-form" data-date="${escapeHtml(dateStr)}">
      <input type="text" name="quickNote" placeholder="Що було, що вирішив…" maxlength="400" autocomplete="off" aria-label="Швидкий запис у щоденник">
      <button type="submit" class="btn btn-primary day-quick-note-btn">Записати</button>
    </form>
    ${lastLine ? `<div class="day-quick-note-last" title="${escapeHtml(lastLine)}">Останній запис: ${escapeHtml(lastLine)}</div>` : ''}`;
}

export function renderQuickNoteBar(entry, dateStr) {
  return `
    <section class="day-card day-quick-note-card">
      ${renderQuickNoteInner(entry, dateStr)}
    </section>`;
}

export function handleDayFeedAction(act, actEl, { state, render, syncCallbacks, onToast }) {
  if (act === 'deadlines-toggle-all') {
    state.dayDeadlinesExpanded = !state.dayDeadlinesExpanded;
    audioFx.playClick();
    render();
    return true;
  }

  if (act === 'feed-toggle-done') {
    const row = Number(actEl.dataset.row);
    const task = (state.tasks || []).find((t) => t.row === row);
    if (!task) return true;
    const prevTask = task.task;
    task.done = true;
    task.status = 'Готово';
    enqueueOfflineOrSend(state, {
      action: 'update',
      targetRow: task.row,
      expectedTask: prevTask,
      fields: {
        done: true,
        sphere: task.sphere,
        task: task.task,
        status: 'Готово',
        priority: task.priority,
        deadline: task.deadline || '',
        time: task.time || '',
        notes: task.notes || ''
      },
      silent: true
    }, syncCallbacks);
    audioFx.playSuccess();
    haptic(14);
    render();
    if (onToast) onToast('Задачу виконано', 'success');
    return true;
  }

  return false;
}

export function handleQuickNoteSubmit(form, { state, render, sendDay, onToast }) {
  const inp = form.querySelector('input[name="quickNote"]');
  const text = String(inp?.value || '').trim();
  if (!text) return false;
  const dateStr = form.dataset.date || state.dayDate;
  const stamp = getTodayLocal().time || '';
  const line = stamp ? `${stamp} — ${text}` : text;
  const prevNote = String(state.journal?.entries?.[dateStr]?.note || '').trim();
  const nextNote = prevNote ? `${prevNote}\n${line}` : line;
  updateDayEntryFields(state.journal, dateStr, { note: nextNote });
  saveJson(STORAGE_JOURNAL, state.journal);
  if (inp) inp.value = '';
  audioFx.playClick();
  haptic(10);
  render();
  if (sendDay) sendDay(dateStr);
  if (onToast) onToast('Записано в щоденник', 'success');
  return true;
}

const SPHERE_ORB_PALETTES = {
  'Крипта': { c1: '#fde68a', c2: '#f59e0b', c3: '#92400e', rim: 'rgba(251, 191, 36, 0.58)', mist: 'rgba(245, 158, 11, 0.24)' },
  'Навчання': { c1: '#bae6fd', c2: '#38bdf8', c3: '#0369a1', rim: 'rgba(56, 189, 248, 0.58)', mist: 'rgba(56, 189, 248, 0.24)' },
  'Життя': { c1: '#a7f3d0', c2: '#10b981', c3: '#065f46', rim: 'rgba(16, 185, 129, 0.58)', mist: 'rgba(16, 185, 129, 0.24)' }
};

const ORB_BUBBLES = [
  { x: 28, r: 2.3, delay: 0.0, dur: 2.8 },
  { x: 46, r: 3.1, delay: 0.7, dur: 3.4 },
  { x: 64, r: 2.0, delay: 1.3, dur: 2.6 },
  { x: 37, r: 2.7, delay: 1.9, dur: 3.1 },
  { x: 56, r: 3.4, delay: 0.4, dur: 3.8 },
  { x: 72, r: 1.8, delay: 2.2, dur: 2.9 },
  { x: 23, r: 1.9, delay: 1.1, dur: 3.3 },
  { x: 50, r: 2.4, delay: 2.5, dur: 2.7 },
  { x: 41, r: 1.7, delay: 0.9, dur: 3.5 },
  { x: 67, r: 2.6, delay: 1.6, dur: 3.2 }
];

function renderSphereOrbSvg(sphere, { total, active, pct, idx }) {
  const pal = SPHERE_ORB_PALETTES[sphere] || SPHERE_ORB_PALETTES['Крипта'];
  const clipId = `sbClip-${idx}`;
  const shellId = `sbShell-${idx}`;
  const liqId = `sbLiq-${idx}`;
  const mistId = `sbMist-${idx}`;
  const specId = `sbSpec-${idx}`;

  let interiorHtml = '';
  if (total === 0) {
    interiorHtml = `
      <ellipse class="sb-orb-mist sb-orb-mist-1" cx="44" cy="54" rx="28" ry="18" fill="url(#${mistId})" />
      <ellipse class="sb-orb-mist sb-orb-mist-2" cx="60" cy="46" rx="22" ry="14" fill="url(#${mistId})" />`;
  } else {
    const fillPct = pct >= 100 ? 100 : Math.round(18 + (pct / 100) * 76);
    const levelY = 100 - fillPct;
    const bubbleCount = active === 0 ? 0 : Math.min(10, Math.max(2, Math.ceil(active / 2)));
    const riseDist = Math.max(14, 86 - levelY);

    const liquidHtml = pct >= 100
      ? `<circle cx="50" cy="50" r="44" fill="url(#${liqId})" />`
      : `
        <g transform="translate(0, ${levelY})">
          <path class="sb-wave sb-wave-back" d="M0,2 Q25,-4 50,2 T100,2 T150,2 T200,2 L200,110 L0,110 Z" fill="${pal.c3}" opacity="0.72" />
          <path class="sb-wave sb-wave-front" d="M0,2 Q25,8 50,2 T100,2 T150,2 T200,2 L200,110 L0,110 Z" fill="url(#${liqId})" />
        </g>
        <ellipse cx="50" cy="${levelY + 2}" rx="42" ry="3.2" fill="${pal.c1}" opacity="0.26" />`;

    const bubblesHtml = ORB_BUBBLES.slice(0, bubbleCount).map((b) => `
      <circle class="sb-orb-bubble" cx="${b.x}" cy="88" r="${b.r}" fill="${pal.c1}"
        style="--sb-rise:-${riseDist}px;animation-delay:${b.delay}s;animation-duration:${b.dur}s" />`).join('');

    interiorHtml = `${liquidHtml}${bubblesHtml}`;
  }

  return `
    <svg class="sb-orb-svg" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <clipPath id="${clipId}"><circle cx="50" cy="50" r="44" /></clipPath>
        <radialGradient id="${shellId}" cx="35%" cy="30%" r="72%">
          <stop offset="0%" stop-color="rgba(255,255,255,0.10)" />
          <stop offset="55%" stop-color="rgba(16,22,33,0.48)" />
          <stop offset="100%" stop-color="rgba(8,12,20,0.86)" />
        </radialGradient>
        <linearGradient id="${liqId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${pal.c2}" stop-opacity="0.88" />
          <stop offset="100%" stop-color="${pal.c3}" stop-opacity="0.96" />
        </linearGradient>
        <radialGradient id="${mistId}" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="${pal.c2}" stop-opacity="0.34" />
          <stop offset="100%" stop-color="${pal.c2}" stop-opacity="0" />
        </radialGradient>
        <linearGradient id="${specId}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="rgba(255,255,255,0.55)" />
          <stop offset="100%" stop-color="rgba(255,255,255,0)" />
        </linearGradient>
      </defs>
      <circle cx="50" cy="50" r="44" fill="url(#${shellId})" />
      <g clip-path="url(#${clipId})">${interiorHtml}</g>
      <circle cx="50" cy="50" r="44" fill="none" stroke="${pal.rim}" stroke-width="1.5" />
      <path d="M22,36 A32,32 0 0,1 66,18" fill="none" stroke="url(#${specId})" stroke-width="3" stroke-linecap="round" />
      <ellipse cx="30" cy="24" rx="6.5" ry="3.2" transform="rotate(-28 30 24)" fill="rgba(255,255,255,0.34)" />
      <path d="M28,83 A34,34 0 0,0 74,80" fill="none" stroke="${pal.c1}" stroke-opacity="0.35" stroke-width="1.6" stroke-linecap="round" />
    </svg>`;
}

export function renderSphereBalanceCard(state, nowInfo, { entry = null, dateStr = '' } = {}) {
  const tasks = state.tasks || [];
  const spheres = ['Крипта', 'Навчання', 'Життя'];
  let totalOverdue = 0;
  let noProgressCount = 0;

  const tilesHtml = spheres.map((sp, idx) => {
    const items = tasks.filter((t) => t.sphere === sp);
    const total = items.length;
    const done = items.filter((t) => t.done).length;
    const active = total - done;
    const overdue = items.filter((t) => !t.done && t.deadline && t.deadline < nowInfo.date).length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    if (overdue > 0) totalOverdue += overdue;
    if (active > 0 && done === 0) noProgressCount += 1;

    const infoBody = total === 0
      ? '<span class="sb-empty">Порожньо</span>'
      : `
        <span class="sb-main-stat">${active > 0 ? `${active} <small>акт.</small>` : 'Все закрито'}</span>
        <span class="sb-metrics">
          <span class="sb-ratio">${done}/${total}</span>
          <span class="sb-pct" data-sphere="${escapeHtml(sp)}">${pct}%</span>
        </span>
        ${overdue > 0 ? `<span class="sb-overdue-tag">${overdue} простр.</span>` : ''}`;

    return `
      <button type="button" class="sb-tile" data-action="jump-sphere" data-sphere="${escapeHtml(sp)}">
        <div class="sb-info">
          <span class="sb-name"><span class="sb-dot" data-sphere="${escapeHtml(sp)}"></span>${escapeHtml(sp)}</span>
          ${infoBody}
        </div>
        <div class="sb-orb-wrap" data-sphere="${escapeHtml(sp)}">${renderSphereOrbSvg(sp, { total, active, pct, idx })}</div>
      </button>`;
  }).join('');

  let statusHint = '<span class="day-hint">Рівно</span>';
  if (totalOverdue > 0) {
    statusHint = `<span class="sb-head-badge is-danger">${totalOverdue} простр.</span>`;
  } else if (noProgressCount > 0) {
    statusHint = `<span class="sb-head-badge is-warn">${noProgressCount} без прогресу</span>`;
  }

  const quickNoteHtml = dateStr
    ? `<div class="day-quick-note-embedded">${renderQuickNoteInner(entry, dateStr)}</div>`
    : '';

  return `
    <section class="day-card day-balance-card">
      <div class="day-card-head">
        <h3 class="day-card-title">Баланс сфер</h3>
        ${statusHint}
      </div>
      <div class="sphere-balance-grid">${tilesHtml}</div>
      ${quickNoteHtml}
    </section>`;
}
