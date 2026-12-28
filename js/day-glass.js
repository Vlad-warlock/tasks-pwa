// «Стакан дня» (одна головна дія з хвилею прогресу + запуск 15-хв таймера) та блок «Цикли» (повторювані задачі з кільцями)
import { MONTHS_SHORT, escapeHtml, shiftDateStr, getTodayLocal } from './utils.js';
import { parseTaskMeta, formatRepeatBadge } from './notes-meta.js';
import { enqueueOfflineOrSend } from './api.js';
import { startFocusTimer } from './timers-dock.js';
import { audioFx, haptic } from './fx.js';

const PRIO_RANK = { 'Високий': 0, 'Середній': 1, 'Низький': 2 };
const RING_R = 10;
const RING_CIRC = 2 * Math.PI * RING_R;

function dateDiffDays(fromStr, toStr) {
  if (!fromStr || !toStr) return 999;
  const a = new Date(`${fromStr}T00:00:00`);
  const b = new Date(`${toStr}T00:00:00`);
  return Math.round((b - a) / 86400000);
}

function scoreGlassTask(t, dateStr) {
  const overdueOrToday = t.deadline && t.deadline <= dateStr ? 0 : 1;
  const inFocus = t.status === 'Фокус' ? 0 : 1;
  const prio = PRIO_RANK[t.priority] ?? 1;
  const dl = t.deadline || '9999-99-99';
  return `${overdueOrToday}_${inFocus}_${prio}_${dl}_${String(t.row).padStart(6, '0')}`;
}

export function pickGlassTask(state, dateStr) {
  const active = (state.tasks || []).filter((t) => !t.done);
  if (!active.length) return null;
  const skipped = new Set(Array.isArray(state.dayGlassSkipped) ? state.dayGlassSkipped : []);
  const pool = active.filter((t) => !skipped.has(t.row));
  const candidates = pool.length ? pool : active;
  return [...candidates].sort((a, b) => scoreGlassTask(a, dateStr).localeCompare(scoreGlassTask(b, dateStr)))[0] || null;
}

function computeDayFillStats(state, dateStr) {
  const todayTasks = (state.tasks || []).filter((t) => t.deadline === dateStr);
  const doneTasks = todayTasks.filter((t) => t.done).length;
  const activeHabits = (state.journal?.habits || []).filter((h) => h.active !== false);
  const doneHabitsSet = new Set(state.journal?.entries?.[dateStr]?.doneHabits || []);
  const doneHabits = activeHabits.filter((h) => doneHabitsSet.has(h.id)).length;
  const total = todayTasks.length + activeHabits.length;
  const done = doneTasks + doneHabits;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  return { done, total, pct, visualPct: Math.min(100, Math.max(12, pct)) };
}

function formatDueBadge(diffDays, deadlineStr) {
  if (!deadlineStr) return { text: 'без дати', cls: '' };
  if (diffDays < 0) return { text: `прострочено ${Math.abs(diffDays)} дн`, cls: 'is-overdue' };
  if (diffDays === 0) return { text: 'сьогодні', cls: 'is-today' };
  if (diffDays === 1) return { text: 'завтра', cls: '' };
  if (diffDays <= 7) return { text: `через ${diffDays} дн`, cls: '' };
  const [, m, d] = deadlineStr.split('-').map(Number);
  return { text: `${d} ${MONTHS_SHORT[(m || 1) - 1] || ''}`, cls: '' };
}

function getRepeatPeriodDays(repeat) {
  if (!repeat) return 7;
  if (repeat.type === 'daily') return 1;
  if (repeat.type === 'weekly') return 7;
  if (repeat.type === 'monthly') return 30;
  return Math.max(1, Number(repeat.value) || 1);
}

export function renderDayGlassCard(state, dateStr, nowInfo) {
  const fill = computeDayFillStats(state, dateStr);
  const task = pickGlassTask(state, dateStr);

  if (!task) {
    return `
      <section class="day-card day-glass-card">
        <div class="day-card-head">
          <h3 class="day-card-title">Стакан дня</h3>
          <span class="tab-badge">${fill.done}/${fill.total}</span>
        </div>
        <p class="dash-empty">Стакан порожній — усі активні задачі закриті.</p>
      </section>`;
  }

  const meta = parseTaskMeta(task.notes);
  const nextStep = meta.checklist.find((c) => !c.done)?.text || '';
  const dueTag = task.deadline
    ? (task.deadline < nowInfo.date ? 'Прострочено' : task.deadline === dateStr ? 'Сьогодні' : task.deadline)
    : '';
  const metaParts = [task.sphere, task.status, dueTag || task.priority].filter(Boolean);

  return `
    <section class="day-card day-glass-card">
      <div class="day-card-head">
        <h3 class="day-card-title">Стакан дня</h3>
        <span class="tab-badge">Готово ${fill.done}/${fill.total} · ${fill.pct}%</span>
      </div>
      <div class="day-glass-stage">
        <div class="day-glass-fill" style="height:${fill.visualPct}%" aria-hidden="true"></div>
        <div class="day-glass-content">
          <div class="day-glass-meta">${escapeHtml(metaParts.join(' · '))}</div>
          <button type="button" class="day-glass-title" data-action="open-task" data-row="${task.row}">${escapeHtml(task.task)}</button>
          ${nextStep ? `<div class="day-glass-step">Крок: ${escapeHtml(nextStep)}</div>` : ''}
          <div class="day-glass-actions">
            <button type="button" class="btn btn-primary day-glass-start" data-action="glass-start-15" data-row="${task.row}">▷ 15 хв</button>
            <button type="button" class="btn btn-ghost day-glass-done" data-action="glass-done" data-row="${task.row}">✓ Готово</button>
            <button type="button" class="btn btn-ghost" data-action="glass-postpone" data-row="${task.row}">На завтра</button>
            <button type="button" class="btn btn-ghost" data-action="glass-skip" data-row="${task.row}">Інша</button>
          </div>
        </div>
      </div>
    </section>`;
}

export function renderDayCyclesCard(state, nowInfo) {
  const cycles = (state.tasks || [])
    .filter((t) => !t.done)
    .map((t) => {
      const meta = parseTaskMeta(t.notes);
      if (!meta.repeat || meta.repeat.type === 'none') return null;
      const diff = dateDiffDays(nowInfo.date, t.deadline);
      return { task: t, repeat: meta.repeat, diff };
    })
    .filter(Boolean)
    .sort((a, b) => a.diff - b.diff);

  if (!cycles.length) return '';

  const expanded = Boolean(state.dayCyclesExpanded);
  const shown = expanded ? cycles : cycles.slice(0, 5);
  const toggleBtn = cycles.length > 5
    ? `<button type="button" class="pill-btn" data-action="cycles-toggle-all">${expanded ? 'Згорнути' : `Усі ${cycles.length}`}</button>`
    : '';

  const rowsHtml = shown.map(({ task, repeat, diff }) => {
    const period = getRepeatPeriodDays(repeat);
    const ratio = diff <= 0 ? 1 : Math.min(1, Math.max(0.15, 1 - (diff / Math.max(1, period))));
    const offset = (RING_CIRC * (1 - ratio)).toFixed(2);
    const due = formatDueBadge(diff, task.deadline);
    const repLabel = formatRepeatBadge(repeat);

    return `
      <button type="button" class="cycle-row ${due.cls}" data-action="open-task" data-row="${task.row}">
        <svg class="cycle-ring" viewBox="0 0 26 26" aria-hidden="true">
          <circle class="cycle-ring-bg" cx="13" cy="13" r="${RING_R}" fill="none" stroke-width="2.5"></circle>
          <circle class="cycle-ring-fg" cx="13" cy="13" r="${RING_R}" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="${RING_CIRC.toFixed(2)}" stroke-dashoffset="${offset}"></circle>
        </svg>
        <div class="cycle-main">
          <span class="cycle-title">${escapeHtml(task.task)}</span>
          <span class="cycle-sub">${escapeHtml(task.sphere)} · ${escapeHtml(repLabel)}</span>
        </div>
        <span class="cycle-due ${due.cls}">${escapeHtml(due.text)}</span>
      </button>`;
  }).join('');

  return `
    <section class="day-card day-cycles-card">
      <div class="day-card-head">
        <h3 class="day-card-title">Цикли <span class="tab-badge">${cycles.length}</span></h3>
        ${toggleBtn}
      </div>
      <div class="day-cycles-list">${rowsHtml}</div>
    </section>`;
}

function syncTaskUpdate(state, task, prevTask, syncCallbacks) {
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

export function handleDayGlassAction(act, actEl, { state, render, syncCallbacks, onToast }) {
  if (act === 'cycles-toggle-all') {
    state.dayCyclesExpanded = !state.dayCyclesExpanded;
    audioFx.playClick();
    render();
    return true;
  }

  const row = Number(actEl.dataset.row);
  const task = (state.tasks || []).find((t) => t.row === row);

  if (act === 'glass-start-15') {
    if (!task) return true;
    startFocusTimer(15, task.task);
    audioFx.playClick();
    haptic(12);
    if (onToast) onToast('Фокус-таймер на 15 хв запущено', 'success');
    return true;
  }

  if (act === 'glass-done') {
    if (!task) return true;
    const prevTask = task.task;
    task.done = true;
    task.status = 'Готово';
    syncTaskUpdate(state, task, prevTask, syncCallbacks);
    audioFx.playSuccess();
    haptic(14);
    render();
    if (onToast) onToast('Виконано!', 'success');
    return true;
  }

  if (act === 'glass-skip') {
    const active = (state.tasks || []).filter((t) => !t.done);
    const skipped = new Set(Array.isArray(state.dayGlassSkipped) ? state.dayGlassSkipped : []);
    if (row) skipped.add(row);
    const remaining = active.filter((t) => !skipped.has(t.row));
    state.dayGlassSkipped = remaining.length ? [...skipped] : [];
    audioFx.playClick();
    haptic(8);
    render();
    return true;
  }

  if (act === 'glass-postpone') {
    if (!task) return true;
    const prevTask = task.task;
    const nextDate = shiftDateStr(getTodayLocal().date, 1);
    task.deadline = nextDate;
    const skipped = new Set(Array.isArray(state.dayGlassSkipped) ? state.dayGlassSkipped : []);
    skipped.add(row);
    state.dayGlassSkipped = [...skipped];
    syncTaskUpdate(state, task, prevTask, syncCallbacks);
    audioFx.playClick();
    haptic(10);
    render();
    if (onToast) onToast('Перенесено на завтра');
    return true;
  }

  return false;
}
