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

export function renderQuickNoteBar(entry, dateStr) {
  const lines = String(entry?.note || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const lastLine = lines.length ? lines[lines.length - 1] : '';

  return `
    <section class="day-card day-quick-note-card">
      <form class="day-quick-note-form" data-date="${escapeHtml(dateStr)}">
        <input type="text" name="quickNote" placeholder="Що було, що вирішив…" maxlength="400" autocomplete="off" aria-label="Швидкий запис у щоденник">
        <button type="submit" class="btn btn-primary day-quick-note-btn" aria-label="Додати в щоденник">+</button>
      </form>
      ${lastLine ? `<div class="day-quick-note-last" title="${escapeHtml(lastLine)}">Останній запис: ${escapeHtml(lastLine)}</div>` : ''}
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

export function renderSphereBalanceCard(state, nowInfo) {
  const tasks = state.tasks || [];
  if (!tasks.length) return '';

  const spheres = ['Крипта', 'Навчання', 'Життя'];
  let dipCount = 0;

  const tilesHtml = spheres.map((sp) => {
    const items = tasks.filter((t) => t.sphere === sp);
    const done = items.filter((t) => t.done).length;
    const active = items.length - done;
    const overdue = items.filter((t) => !t.done && t.deadline && t.deadline < nowInfo.date).length;
    const pct = items.length ? Math.round((done / items.length) * 100) : 0;
    const isDip = overdue > 0 || (active > 0 && done === 0);
    if (isDip) dipCount += 1;
    const subText = overdue > 0 ? `${overdue} простр.` : items.length ? `${done}/${items.length} закр.` : 'Порожньо';

    return `
      <button type="button" class="sb-tile${isDip ? ' is-dip' : ''}" data-action="jump-sphere" data-sphere="${escapeHtml(sp)}">
        <div class="sb-head">
          <span class="sb-name"><span class="sb-dot" data-sphere="${escapeHtml(sp)}"></span>${escapeHtml(sp)}</span>
          ${isDip ? '<span class="sb-dip" title="Є прострочені або 0 закритих">!</span>' : ''}
        </div>
        <div class="sb-bar"><span class="sb-bar-fill" data-sphere="${escapeHtml(sp)}" style="width:${pct}%"></span></div>
        <div class="sb-sub${overdue > 0 ? ' is-overdue' : ''}">${escapeHtml(subText)}</div>
      </button>`;
  }).join('');

  const statusHint = dipCount > 0
    ? `<span class="sb-head-alert">${dipCount} потребує уваги</span>`
    : '<span class="day-hint">Рівно</span>';

  return `
    <section class="day-card day-balance-card">
      <div class="day-card-head">
        <h3 class="day-card-title">Баланс сфер</h3>
        ${statusHint}
      </div>
      <div class="sphere-balance-grid">${tilesHtml}</div>
    </section>`;
}
