// Жива стрічка «День / Сьогодні»: Найближча подія, Терміни (7 днів із чекбоксом) та Швидкий запис у щоденник
import { MONTHS_SHORT, STORAGE_JOURNAL, escapeHtml, saveJson, shiftDateStr, getTodayLocal } from './utils.js';
import { parseTaskMeta } from './notes-meta.js';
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

export function renderNextEventCard(state, nowInfo, excludeRow = null) {
  const upcoming = (state.tasks || [])
    .filter((t) => !t.done && t.deadline && t.time && t.deadline >= nowInfo.date && (excludeRow == null || t.row !== excludeRow))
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

function renderDeadlineRow(t, todayStr) {
  const isOverdue = t.deadline < todayStr;
  const isHigh = t.priority === 'Високий';
  const chk = parseTaskMeta(t.notes || '').checklist || [];
  const chkDone = chk.filter((c) => c.done).length;
  const chkHtml = chk.length ? `<span class="dl-check-pill" title="Чекліст">${chkDone}/${chk.length}</span>` : '';
  const prioHtml = isHigh ? '<span class="dl-prio-high" title="Високий пріоритет" aria-label="Високий пріоритет"></span>' : '';
  const reschedLabel = isOverdue ? 'Сьогодні' : '+1д';
  const reschedTitle = isOverdue ? 'Перенести на сьогодні' : 'Перенести на +1 день';

  return `
    <div class="dl-row${isOverdue ? ' is-overdue' : ''}${isHigh ? ' is-high' : ''}" data-sphere="${escapeHtml(t.sphere)}">
      <button type="button" class="dl-check" data-action="feed-toggle-done" data-row="${t.row}" aria-label="Позначити «${escapeHtml(t.task)}» виконаною"></button>
      <button type="button" class="dl-main" data-action="open-task" data-row="${t.row}">
        ${prioHtml}
        <span class="dl-title">${escapeHtml(t.task)}</span>
        <span class="dl-meta">
          ${chkHtml}
          ${t.time ? `<span class="dl-time">${escapeHtml(t.time)}</span>` : ''}
        </span>
      </button>
      <button type="button" class="dl-reschedule-btn" data-action="feed-reschedule" data-row="${t.row}" title="${reschedTitle}">${reschedLabel}</button>
    </div>`;
}

function renderDeadlineGroups(items, todayStr, { hideSingleLabel = false, omitTodayWhenSolo = false } = {}) {
  const groups = new Map();
  for (const t of items) {
    const key = t.deadline < todayStr ? '__overdue__' : t.deadline;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  }
  const entries = [...groups.entries()];
  return entries.map(([key, list]) => {
    const skipLabel = (hideSingleLabel && entries.length === 1)
      || (omitTodayWhenSolo && entries.length === 1 && key === todayStr);
    const lbl = key === '__overdue__'
      ? { text: 'Прострочені', cls: 'is-overdue' }
      : (entries.length > 1 && key === todayStr
        ? { text: 'Сьогодні', cls: 'is-today' }
        : formatGroupLabel(key, todayStr));
    return `
      <div class="dl-group">
        ${skipLabel ? '' : `<div class="dl-group-label ${lbl.cls}">${escapeHtml(lbl.text)}</div>`}
        <div class="dl-group-list">${list.map((t) => renderDeadlineRow(t, todayStr)).join('')}</div>
      </div>`;
  }).join('');
}

export function renderUpcomingDeadlinesCard(state, dateStr, nowInfo) {
  const todayStr = nowInfo.date;
  const horizon = shiftDateStr(todayStr, 7);
  const all = (state.tasks || [])
    .filter((t) => !t.done && t.deadline && t.deadline <= horizon)
    .sort((a, b) => `${a.deadline} ${a.time || '99:99'}`.localeCompare(`${b.deadline} ${b.time || '99:99'}`) || a.row - b.row);

  if (!all.length) return '';

  const nowItems = all.filter((t) => t.deadline <= todayStr);
  const laterItems = all.filter((t) => t.deadline > todayStr);
  const expanded = Boolean(state.dayDeadlinesExpanded);
  const shownNow = expanded ? nowItems : nowItems.slice(0, 6);
  const shownLater = expanded ? laterItems : laterItems.slice(0, 6);
  const hasOverflow = nowItems.length > 6 || laterItems.length > 6;

  const toggleBtn = hasOverflow
    ? `<button type="button" class="pill-btn" data-action="deadlines-toggle-all">${expanded ? 'Згорнути' : `Усі ${all.length}`}</button>`
    : '';

  const bToday = formatDayBadge(todayStr);
  const nowColBody = nowItems.length
    ? renderDeadlineGroups(shownNow, todayStr, { omitTodayWhenSolo: true })
    : '<div class="dl-col-empty">На сьогодні чисто</div>';
  const laterUniqueDates = [...new Set(laterItems.map((t) => t.deadline))];
  const hasSingleLaterDate = laterUniqueDates.length === 1;
  const laterColTitle = hasSingleLaterDate
    ? formatGroupLabel(laterUniqueDates[0], todayStr).text
    : 'Завтра та далі';
  const laterColBody = laterItems.length
    ? renderDeadlineGroups(shownLater, todayStr, { hideSingleLabel: hasSingleLaterDate })
    : '<div class="dl-col-empty">Далі на 7 днів вільно</div>';

  return `
    <section class="day-card day-deadlines-card">
      <div class="day-card-head">
        <h3 class="day-card-title">Терміни <span class="tab-badge">${all.length}</span></h3>
        ${toggleBtn}
      </div>
      <div class="dl-board">
        <div class="dl-col${nowItems.length ? '' : ' is-empty'}">
          <div class="dl-col-head">
            <span class="dl-col-title is-today">Сьогодні · ${escapeHtml(bToday.dayNum)} ${escapeHtml(bToday.wd)}</span>
            <span class="tab-badge">${nowItems.length}</span>
          </div>
          ${nowColBody}
        </div>
        <div class="dl-col${laterItems.length ? '' : ' is-empty'}">
          <div class="dl-col-head">
            <span class="dl-col-title">${escapeHtml(laterColTitle)}</span>
            <span class="tab-badge">${laterItems.length}</span>
          </div>
          ${laterColBody}
        </div>
      </div>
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

function sendTaskFeedUpdate(state, task, prevTask, syncCallbacks) {
  enqueueOfflineOrSend(state, {
    action: 'update',
    targetRow: task.row,
    expectedTask: prevTask,
    fields: {
      done: Boolean(task.done),
      sphere: task.sphere,
      task: task.task,
      status: task.status,
      priority: task.priority,
      deadline: task.deadline || '',
      time: task.time || '',
      notes: task.notes || ''
    },
    silent: true
  }, syncCallbacks);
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
    sendTaskFeedUpdate(state, task, prevTask, syncCallbacks);
    audioFx.playSuccess();
    haptic(14);
    render();
    if (onToast) onToast('Задачу виконано', 'success');
    return true;
  }

  if (act === 'feed-reschedule') {
    const row = Number(actEl.dataset.row);
    const task = (state.tasks || []).find((t) => t.row === row);
    if (!task) return true;
    const todayStr = getTodayLocal().date;
    const isOverdue = Boolean(task.deadline && task.deadline < todayStr);
    const nextDeadline = isOverdue ? todayStr : shiftDateStr(task.deadline || todayStr, 1);
    const prevTask = task.task;
    task.deadline = nextDeadline;
    sendTaskFeedUpdate(state, task, prevTask, syncCallbacks);
    audioFx.playClick();
    haptic(10);
    render();
    if (onToast) onToast(isOverdue ? 'Перенесено на сьогодні' : 'Перенесено на +1 день', 'success');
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
  { x: 30, r: 3.1, dx: 3, rise: 54, delay: 0.0, dur: 2.8 },
  { x: 50, r: 4.2, dx: -3, rise: 60, delay: 0.2, dur: 3.4 },
  { x: 66, r: 2.6, dx: -2, rise: 48, delay: 0.6, dur: 2.6 },
  { x: 38, r: 3.6, dx: 4, rise: 56, delay: 1.1, dur: 3.1 },
  { x: 58, r: 4.6, dx: -4, rise: 62, delay: 0.4, dur: 3.8 },
  { x: 72, r: 2.4, dx: -3, rise: 46, delay: 1.5, dur: 2.9 },
  { x: 26, r: 2.5, dx: 3, rise: 50, delay: 0.9, dur: 3.3 },
  { x: 46, r: 3.3, dx: 2, rise: 58, delay: 1.9, dur: 2.7 },
  { x: 42, r: 2.3, dx: -2, rise: 52, delay: 1.4, dur: 3.5 },
  { x: 63, r: 3.5, dx: 3, rise: 55, delay: 2.2, dur: 3.2 }
];

const ORB_DUST = [
  { x: 36, y: 58, r: 1.6, dx: 5, dy: -12, delay: 0.0, dur: 4.2 },
  { x: 58, y: 46, r: 1.4, dx: -4, dy: -10, delay: 1.2, dur: 5.0 },
  { x: 48, y: 66, r: 1.8, dx: 3, dy: -14, delay: 2.1, dur: 4.6 }
];

export function renderSphereOrbSvg(sphere, { total = 0, active = 0, pct = 0, idx = 0, idPrefix = 'sb' } = {}) {
  const pal = SPHERE_ORB_PALETTES[sphere] || SPHERE_ORB_PALETTES['Крипта'];
  const clipId = `${idPrefix}Clip-${idx}`;
  const shellId = `${idPrefix}Shell-${idx}`;
  const glowId = `${idPrefix}Glow-${idx}`;
  const liqId = `${idPrefix}Liq-${idx}`;
  const bubId = `${idPrefix}Bub-${idx}`;
  const mistId = `${idPrefix}Mist-${idx}`;
  const specId = `${idPrefix}Spec-${idx}`;

  let interiorHtml = `<circle cx="50" cy="54" r="40" fill="url(#${glowId})" />`;
  if (total === 0) {
    const dustHtml = ORB_DUST.map((d) => `
      <circle cx="${d.x}" cy="${d.y}" r="${d.r}" fill="${pal.c1}" opacity="0.2">
        <animateTransform attributeName="transform" type="translate" values="0 0; ${d.dx} ${d.dy}; 0 0" dur="${d.dur}s" begin="${d.delay}s" repeatCount="indefinite" />
        <animate attributeName="opacity" values="0.15;0.85;0.15" dur="${d.dur}s" begin="${d.delay}s" repeatCount="indefinite" />
      </circle>`).join('');

    interiorHtml += `
      <ellipse cx="42" cy="56" rx="34" ry="22" fill="url(#${mistId})">
        <animateTransform attributeName="transform" type="translate" values="-6 3; 7 -4; -6 3" dur="6s" repeatCount="indefinite" />
      </ellipse>
      <ellipse cx="60" cy="46" rx="28" ry="18" fill="url(#${mistId})">
        <animateTransform attributeName="transform" type="translate" values="6 -3; -7 4; 6 -3" dur="8s" repeatCount="indefinite" />
      </ellipse>
      ${dustHtml}`;
  } else {
    const fillPct = pct >= 100 ? 100 : Math.round(32 + (pct / 100) * 62);
    const levelY = 100 - fillPct;
    const bubbleCount = active === 0 ? 0 : Math.min(10, Math.max(3, Math.ceil(active / 2)));

    const liquidHtml = pct >= 100
      ? `<circle cx="50" cy="50" r="44" fill="url(#${liqId})" />`
      : `
        <g transform="translate(0, ${levelY})">
          <path d="M0,0 Q25,-7 50,0 T100,0 T150,0 T200,0 L200,110 L0,110 Z" fill="${pal.c3}" opacity="0.78">
            <animateTransform attributeName="transform" type="translate" from="-100 0" to="0 0" dur="5.4s" repeatCount="indefinite" />
          </path>
          <path d="M0,0 Q25,7 50,0 T100,0 T150,0 T200,0 L200,110 L0,110 Z" fill="url(#${liqId})">
            <animateTransform attributeName="transform" type="translate" from="0 0" to="-100 0" dur="3.6s" repeatCount="indefinite" />
          </path>
        </g>
        <ellipse cx="50" cy="${levelY + 1}" rx="40" ry="3.4" fill="${pal.c1}" opacity="0.32">
          <animate attributeName="opacity" values="0.22;0.48;0.22" dur="2.8s" repeatCount="indefinite" />
        </ellipse>`;

    const bubblesHtml = ORB_BUBBLES.slice(0, bubbleCount).map((b) => `
      <circle cx="${b.x}" cy="84" r="${b.r}" fill="url(#${bubId})" opacity="0">
        <animateTransform attributeName="transform" type="translate" values="0 0; ${b.dx} -${Math.round(b.rise / 2)}; 0 -${b.rise}" dur="${b.dur}s" begin="${b.delay}s" repeatCount="indefinite" />
        <animate attributeName="opacity" values="0;0.92;0.8;0" dur="${b.dur}s" begin="${b.delay}s" repeatCount="indefinite" />
      </circle>`).join('');

    interiorHtml += `${liquidHtml}${bubblesHtml}`;
  }

  return `
    <svg class="sb-orb-svg" viewBox="-10 -10 120 120" aria-hidden="true">
      <defs>
        <clipPath id="${clipId}"><circle cx="50" cy="50" r="44" /></clipPath>
        <radialGradient id="${shellId}" cx="35%" cy="30%" r="72%">
          <stop offset="0%" stop-color="rgba(255,255,255,0.12)" />
          <stop offset="55%" stop-color="rgba(16,22,33,0.44)" />
          <stop offset="100%" stop-color="rgba(8,12,20,0.84)" />
        </radialGradient>
        <radialGradient id="${glowId}" cx="50%" cy="62%" r="55%">
          <stop offset="0%" stop-color="${pal.c2}" stop-opacity="0.22" />
          <stop offset="100%" stop-color="${pal.c2}" stop-opacity="0" />
        </radialGradient>
        <linearGradient id="${liqId}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${pal.c1}" stop-opacity="0.38" />
          <stop offset="28%" stop-color="${pal.c2}" stop-opacity="0.90" />
          <stop offset="100%" stop-color="${pal.c3}" stop-opacity="0.98" />
        </linearGradient>
        <radialGradient id="${bubId}" cx="35%" cy="35%" r="65%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0.92" />
          <stop offset="45%" stop-color="${pal.c1}" stop-opacity="0.86" />
          <stop offset="100%" stop-color="${pal.c2}" stop-opacity="0.12" />
        </radialGradient>
        <radialGradient id="${mistId}" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="${pal.c1}" stop-opacity="0.38" />
          <stop offset="55%" stop-color="${pal.c2}" stop-opacity="0.18" />
          <stop offset="100%" stop-color="${pal.c2}" stop-opacity="0" />
        </radialGradient>
        <linearGradient id="${specId}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="rgba(255,255,255,0.62)" />
          <stop offset="100%" stop-color="rgba(255,255,255,0)" />
        </linearGradient>
      </defs>
      <circle class="orb-astro-ring" cx="50" cy="50" r="53" fill="none" stroke="rgba(226, 184, 102, 0.34)" stroke-width="0.9" stroke-dasharray="3 5" />
      <ellipse class="orb-astro-ring" cx="50" cy="50" rx="56" ry="20" transform="rotate(-24 50 50)" fill="none" stroke="rgba(226, 184, 102, 0.42)" stroke-width="0.9" />
      <circle cx="50" cy="50" r="44" fill="url(#${shellId})" />
      <g clip-path="url(#${clipId})">${interiorHtml}</g>
      <circle cx="50" cy="50" r="44" fill="none" stroke="${pal.rim}" stroke-width="1.5" />
      <path d="M22,36 A32,32 0 0,1 66,18" fill="none" stroke="url(#${specId})" stroke-width="3" stroke-linecap="round" />
      <ellipse cx="30" cy="24" rx="6.5" ry="3.2" transform="rotate(-28 30 24)" fill="rgba(255,255,255,0.36)" />
      <path d="M28,83 A34,34 0 0,0 74,80" fill="none" stroke="${pal.c1}" stroke-opacity="0.4" stroke-width="1.7" stroke-linecap="round" />
      <circle class="orb-astro-ring" cx="98" cy="29" r="2.2" fill="#f6df9e" />
      <circle class="orb-astro-ring" cx="4" cy="72" r="1.7" fill="${pal.c1}" opacity="0.85" />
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
