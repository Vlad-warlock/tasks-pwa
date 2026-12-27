// Ранковий ритуал (перенос прострочених на сьогодні) та погодинний тайм-блокінг у вкладці «День»
import { escapeHtml, getTodayLocal } from './utils.js';
import { enqueueOfflineOrSend } from './api.js';
import { audioFx } from './fx.js';

function parseHour(timeStr) {
  const m = String(timeStr || '').match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return { h, min };
}

export function getOverdueActiveTasks(tasks, todayStr) {
  return (tasks || []).filter((t) => !t.done && t.deadline && t.deadline < todayStr);
}

export function renderRitualCarryBtn(state, dateStr, nowInfo) {
  if (dateStr !== nowInfo.date) return '';
  const overdue = getOverdueActiveTasks(state.tasks, nowInfo.date);
  if (!overdue.length) return '';
  return `<button type="button" class="pill-btn day-ritual-btn" data-action="carry-overdue-today" title="Перенести всі прострочені задачі на сьогодні">Перенести прострочені (${overdue.length})</button>`;
}

export function renderDayTimelineCard(state, dateStr, nowInfo, isOpen = false) {
  const dayTasks = (state.tasks || []).filter((t) => t.deadline === dateStr);
  const timedByHour = new Map();
  const untimed = [];
  let minH = 8;
  let maxH = 22;

  dayTasks.forEach((t) => {
    const parsed = parseHour(t.time);
    if (!parsed) {
      untimed.push(t);
      return;
    }
    if (parsed.h < minH) minH = parsed.h;
    if (parsed.h > maxH) maxH = parsed.h;
    if (!timedByHour.has(parsed.h)) timedByHour.set(parsed.h, []);
    timedByHour.get(parsed.h).push(t);
  });

  const isToday = dateStr === nowInfo.date;
  const nowParsed = isToday ? parseHour(nowInfo.time) : null;
  const nowHour = nowParsed ? nowParsed.h : -1;

  const rowsHtml = [];
  for (let h = minH; h <= maxH; h++) {
    const hourLabel = `${String(h).padStart(2, '0')}:00`;
    const list = (timedByHour.get(h) || []).sort((a, b) => String(a.time).localeCompare(String(b.time)));
    const isNowRow = isToday && h === nowHour;

    const blocksHtml = list.map((t) => {
      const doneCls = t.done ? ' is-done' : '';
      return `
        <button type="button" class="tb-block${doneCls}" data-sphere="${escapeHtml(t.sphere)}" data-action="open-task" data-row="${t.row}">
          <span class="tb-block-time">${escapeHtml(t.time)}</span>
          <span class="tb-block-title">${escapeHtml(t.task)}</span>
          <span class="tb-block-meta">${escapeHtml(t.sphere)}</span>
        </button>`;
    }).join('');

    const nowLineHtml = isNowRow
      ? `<div class="tb-now-line" aria-label="Поточний час ${escapeHtml(nowInfo.time)}"><span>${escapeHtml(nowInfo.time)}</span><i></i></div>`
      : '';

    rowsHtml.push(`
      <div class="tb-row${list.length ? ' has-blocks' : ''}${isNowRow ? ' is-now' : ''}">
        <span class="tb-hour">${hourLabel}</span>
        <div class="tb-slot">
          ${nowLineHtml}
          ${blocksHtml}
          <button type="button" class="tb-add-slot" data-action="add-on-slot" data-date="${escapeHtml(dateStr)}" data-time="${hourLabel}" title="Додати задачу на ${hourLabel}">+</button>
        </div>
      </div>`);
  }

  const untimedHtml = untimed.length
    ? `
      <div class="tb-untimed">
        <span class="tb-untimed-label">На цей день без часу (${untimed.length}):</span>
        <div class="tb-untimed-list">
          ${untimed.map((t) => `
            <button type="button" class="tb-untimed-chip${t.done ? ' is-done' : ''}" data-sphere="${escapeHtml(t.sphere)}" data-action="open-task" data-row="${t.row}">
              ${escapeHtml(t.task)}
            </button>`).join('')}
        </div>
      </div>`
    : '';

  return `
    <details class="day-card day-timeline-details" data-day-section="timeline"${isOpen ? ' open' : ''}>
      <summary class="day-card-head day-timeline-summary">
        <h3 class="day-card-title">Тайм-блокінг дня <span class="tab-badge">${dayTasks.length}</span></h3>
        <span class="day-collapse-right">
          <span class="day-hint">Погодинний розклад</span>
          <span class="day-timeline-chevron" aria-hidden="true">▾</span>
        </span>
      </summary>
      <div class="day-timeline-body">
        <div class="day-timeline-bar">
          <button type="button" class="pill-btn" data-action="add-on-date" data-date="${escapeHtml(dateStr)}">+ Задача на день</button>
        </div>
        ${untimedHtml}
        <div class="tb-grid">${rowsHtml.join('')}</div>
      </div>
    </details>`;
}

export function rescheduleOverdueToToday(appCtx) {
  const { state, saveCache, render, syncCallbacks, showToast } = appCtx;
  const today = getTodayLocal().date;
  const overdue = getOverdueActiveTasks(state.tasks, today);
  if (!overdue.length) {
    showToast('Прострочених задач немає', 'success');
    return;
  }

  overdue.forEach((t) => {
    const prevTask = t.task;
    t.deadline = today;
    enqueueOfflineOrSend(state, {
      action: 'update',
      targetRow: t.row,
      expectedTask: prevTask,
      fields: {
        done: t.done,
        sphere: t.sphere,
        task: t.task,
        status: t.status,
        priority: t.priority,
        deadline: today,
        time: t.time || '',
        notes: t.notes || ''
      },
      silent: true
    }, syncCallbacks);
  });

  saveCache();
  render();
  audioFx.playSuccess();
  showToast(`Перенесено на сьогодні: ${overdue.length}`, 'success');
}
