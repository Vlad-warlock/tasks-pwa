// Режими перегляду «Календар» та «Дашборд прогресу %» (відповідник вкладки «Канбан і Дашборд»)
import {
  STATUS_COLUMNS,
  MONTHS_FULL,
  MONTHS_SHORT,
  escapeHtml,
  isTaskOverdue,
  getDeadlineInfo
} from './utils.js';
import { WEEKDAYS, parseTaskMeta, doesRepeatOccurOnDate } from './notes-meta.js';
import { createDefaultJournal } from './day-view.js';
import { renderSphereOrbSvg } from './day-feed.js';
import {
  renderJournalTrendCard,
  renderTagDonutCard,
  renderRecordsAndExtremesCard,
  renderMonthlySummaryCard
} from './analytics.js';
import { renderWeeklyReviewCard } from './weekly-review.js';

function formatIsoDate(dt) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
}

function shiftIsoDate(dateStr, deltaDays) {
  const p = String(dateStr || '').split('-').map(Number);
  const dt = p.length === 3 ? new Date(p[0], p[1] - 1, p[2] + deltaDays) : new Date();
  return formatIsoDate(dt);
}

export function handleCalendarAction(act, actEl, state, getTodayLocal) {
  if (act === 'cal-select-day') {
    state.calSelectedDate = actEl.dataset.date;
    return true;
  }
  if (act === 'cal-mode') {
    state.calMode = actEl.dataset.mode === 'week' ? 'week' : 'month';
    return true;
  }
  if (act === 'cal-prev' || act === 'cal-next') {
    const dir = act === 'cal-prev' ? -1 : 1;
    if (state.calMode === 'week') {
      const next = shiftIsoDate(state.calSelectedDate || getTodayLocal().date, dir * 7);
      const [y, m] = next.split('-').map(Number);
      state.calSelectedDate = next;
      state.calYear = y;
      state.calMonth = m - 1;
      return true;
    }
    state.calMonth += dir;
    if (state.calMonth < 0) { state.calMonth = 11; state.calYear--; }
    else if (state.calMonth > 11) { state.calMonth = 0; state.calYear++; }
    const ym = `${state.calYear}-${String(state.calMonth + 1).padStart(2, '0')}`;
    const today = getTodayLocal().date;
    if (!state.calSelectedDate?.startsWith(ym)) state.calSelectedDate = today.startsWith(ym) ? today : `${ym}-01`;
    return true;
  }
  if (act === 'cal-today') {
    const d = new Date();
    state.calYear = d.getFullYear();
    state.calMonth = d.getMonth();
    state.calSelectedDate = getTodayLocal().date;
    return true;
  }
  return false;
}

export function renderCalendarView(filteredTasks, state, nowInfo) {
  const calMode = state.calMode === 'week' ? 'week' : 'month';
  const isWeek = calMode === 'week';
  const year = state.calYear;
  const month = state.calMonth;
  const selectedDate = state.calSelectedDate || nowInfo.date;

  const byDate = new Map();
  const unscheduled = [];
  const repeating = [];

  for (const t of filteredTasks) {
    const meta = parseTaskMeta(t.notes);
    if (!t.done && meta.repeat && meta.repeat.type !== 'none') {
      repeating.push({ task: t, repeat: meta.repeat });
    }
    if (!t.deadline) {
      if (!t.done && (!meta.repeat || meta.repeat.type === 'none')) unscheduled.push(t);
      continue;
    }
    if (!byDate.has(t.deadline)) byDate.set(t.deadline, []);
    byDate.get(t.deadline).push(t);
  }

  const pad = (n) => String(n).padStart(2, '0');
  const visibleDays = [];
  let padBefore = 0;
  let toolbarTitle = `${MONTHS_FULL[month]} ${year}`;

  if (isWeek) {
    const sp = selectedDate.split('-').map(Number);
    const anchor = sp.length === 3 ? new Date(sp[0], sp[1] - 1, sp[2]) : new Date(year, month, 1);
    const isoWd = anchor.getDay() === 0 ? 7 : anchor.getDay();
    const monday = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() - (isoWd - 1));
    for (let i = 0; i < 7; i++) {
      const dt = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
      visibleDays.push({ dateStr: formatIsoDate(dt), dayNum: dt.getDate() });
    }
    const sun = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6);
    toolbarTitle = monday.getMonth() === sun.getMonth()
      ? `${monday.getDate()}–${sun.getDate()} ${MONTHS_SHORT[monday.getMonth()]}`
      : `${monday.getDate()} ${MONTHS_SHORT[monday.getMonth()]} – ${sun.getDate()} ${MONTHS_SHORT[sun.getMonth()]}`;
  } else {
    const firstDay = new Date(year, month, 1);
    padBefore = (firstDay.getDay() === 0 ? 7 : firstDay.getDay()) - 1;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    for (let d = 1; d <= daysInMonth; d++) {
      visibleDays.push({ dateStr: `${year}-${pad(month + 1)}-${pad(d)}`, dayNum: d });
    }
  }

  // Проекція циклічних задач на видимі майбутні дні (без дублювання рядків у Sheets)
  for (const { dateStr } of visibleDays) {
    for (const { task, repeat } of repeating) {
      if (!doesRepeatOccurOnDate(task.deadline, repeat, dateStr, nowInfo.date)) continue;
      if (!byDate.has(dateStr)) byDate.set(dateStr, []);
      byDate.get(dateStr).push({ ...task, isVirtualRepeat: true });
    }
  }

  const cells = [];
  for (let i = 0; i < padBefore; i++) cells.push('<div class="cal-cell is-pad"></div>');

  const maxChips = isWeek ? 8 : 3;
  for (const { dateStr, dayNum } of visibleDays) {
    const isToday = dateStr === nowInfo.date;
    const isSelected = dateStr === selectedDate;
    const dayTasks = (byDate.get(dateStr) || []).slice().sort((a, b) =>
      Number(Boolean(a.done)) - Number(Boolean(b.done)) || Number(Boolean(a.isVirtualRepeat)) - Number(Boolean(b.isVirtualRepeat))
    );
    const shown = dayTasks.slice(0, maxChips);
    const restCount = dayTasks.length - shown.length;

    const dotsHtml = dayTasks.slice(0, 4).map((t) => {
      const overdue = !t.isVirtualRepeat && isTaskOverdue(t, nowInfo);
      const cls = t.isVirtualRepeat ? ' is-repeat' : t.done ? ' is-done' : overdue ? ' is-overdue' : '';
      return `<span class="cal-dot${cls}" data-sphere="${escapeHtml(t.sphere)}"></span>`;
    }).join('');

    const itemsHtml = shown.map((t) => {
      const overdue = !t.isVirtualRepeat && isTaskOverdue(t, nowInfo);
      const cls = t.isVirtualRepeat ? ' is-repeat-proj' : t.done ? ' is-done' : overdue ? ' is-overdue' : '';
      const prefix = t.isVirtualRepeat ? '<span class="cal-chip-rep" aria-hidden="true">↻</span>' : '';
      return `
        <button type="button" class="cal-task-chip${cls}" data-action="open-task" data-row="${t.row}" data-sphere="${escapeHtml(t.sphere)}" title="${escapeHtml(t.task)}${t.isVirtualRepeat ? ' (цикл)' : ''}">
          ${prefix}${t.time ? `<span class="cal-chip-time">${escapeHtml(t.time)}</span>` : ''}
          <span class="cal-chip-title">${escapeHtml(t.task)}</span>
        </button>`;
    }).join('');

    cells.push(`
      <div class="cal-cell${isToday ? ' is-today' : ''}${isSelected ? ' is-selected' : ''}" data-action="cal-select-day" data-date="${dateStr}">
        <div class="cal-cell-head">
          <span class="cal-day-num">${dayNum}</span>
          <button type="button" class="cal-add-day" data-action="add-on-date" data-date="${dateStr}" title="Додати задачу на ${dateStr}">+</button>
        </div>
        <div class="cal-dots" aria-hidden="true">${dotsHtml}</div>
        <div class="cal-cell-list">
          ${itemsHtml}
          ${restCount > 0 ? `<span class="cal-more">+${restCount} ще</span>` : ''}
        </div>
      </div>`);
  }

  const selParts = selectedDate.split('-').map(Number);
  const selTitle = selParts.length === 3
    ? `${selectedDate === nowInfo.date ? 'Сьогодні, ' : ''}${selParts[2]} ${MONTHS_SHORT[(selParts[1] || 1) - 1] || ''}`
    : selectedDate;
  const selTasks = (byDate.get(selectedDate) || []).slice().sort((a, b) =>
    Number(Boolean(a.done)) - Number(Boolean(b.done)) || Number(Boolean(a.isVirtualRepeat)) - Number(Boolean(b.isVirtualRepeat))
  );
  const agendaListHtml = selTasks.length
    ? selTasks.map((t) => {
      const isVirt = Boolean(t.isVirtualRepeat);
      const dl = isVirt ? { overdue: false } : getDeadlineInfo(t, nowInfo);
      const cls = [t.done ? ' is-done' : '', dl.overdue ? ' is-overdue' : '', isVirt ? ' is-repeat-proj' : ''].join('');
      const leftCtrl = isVirt
        ? '<span class="cal-agenda-repeat-ico" aria-hidden="true">↻</span>'
        : `<button type="button" class="task-check" data-action="toggle-done" data-row="${t.row}" aria-label="Перемкнути виконання">
            <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.2 3.2L13 4.5"/></svg>
          </button>`;
      return `
        <div class="cal-agenda-item${cls}" data-action="open-task" data-row="${t.row}" data-sphere="${escapeHtml(t.sphere)}">
          ${leftCtrl}
          <div class="cal-agenda-main">
            <span class="cal-agenda-title">${escapeHtml(t.task)}</span>
            <div class="cal-agenda-meta">
              <span class="badge badge-sphere" data-sphere="${escapeHtml(t.sphere)}">${escapeHtml(t.sphere)}</span>
              ${t.time ? `<span class="badge">${escapeHtml(t.time)}</span>` : ''}
              ${isVirt ? '<span class="badge badge-repeat">↻ Цикл</span>' : ''}
              ${dl.overdue ? '<span class="badge badge-deadline is-overdue">прострочено</span>' : ''}
            </div>
          </div>
        </div>`;
    }).join('')
    : '<p class="dash-empty">На цей день задач немає.</p>';

  const agendaHtml = `
    <section class="cal-mobile-agenda" aria-label="Задачі обраного дня">
      <div class="cal-agenda-head">
        <h3 class="cal-agenda-title-head">${escapeHtml(selTitle)} <span class="tab-badge">${selTasks.length}</span></h3>
        <button type="button" class="btn btn-primary cal-agenda-add" data-action="add-on-date" data-date="${escapeHtml(selectedDate)}">+ Задача</button>
      </div>
      <div class="cal-agenda-list">${agendaListHtml}</div>
    </section>`;

  const unscheduledHtml = unscheduled.length
    ? `
      <div class="cal-unscheduled">
        <h3 class="cal-sub-title">Активні без дати дедлайну (${unscheduled.length})</h3>
        <div class="cal-unscheduled-chips">
          ${unscheduled.map((t) => `<button type="button" class="cal-task-chip" data-action="open-task" data-row="${t.row}" data-sphere="${escapeHtml(t.sphere)}">${escapeHtml(t.task)}</button>`).join('')}
        </div>
      </div>`
    : '';

  return `
    <div class="calendar-view">
      <div class="cal-toolbar">
        <div class="cal-nav-group">
          <button type="button" class="icon-btn" data-action="cal-prev" aria-label="${isWeek ? 'Попередній тиждень' : 'Попередній місяць'}">&lsaquo;</button>
          <h2 class="cal-month-title">${escapeHtml(toolbarTitle)}</h2>
          <button type="button" class="icon-btn" data-action="cal-next" aria-label="${isWeek ? 'Наступний тиждень' : 'Наступний місяць'}">&rsaquo;</button>
        </div>
        <div class="cal-toolbar-right">
          <div class="cal-mode-switch" role="tablist" aria-label="Масштаб календаря">
            <button type="button" class="cal-mode-btn${!isWeek ? ' is-active' : ''}" data-action="cal-mode" data-mode="month">Місяць</button>
            <button type="button" class="cal-mode-btn${isWeek ? ' is-active' : ''}" data-action="cal-mode" data-mode="week">Тиждень</button>
          </div>
          <button type="button" class="btn btn-ghost" data-action="cal-today">Сьогодні</button>
        </div>
      </div>

      <div class="cal-weekdays">
        ${WEEKDAYS.map((w) => `<div class="cal-wd-head">${w}</div>`).join('')}
      </div>
      <div class="cal-grid${isWeek ? ' is-week-mode' : ''}">${cells.join('')}</div>
      ${agendaHtml}
      ${unscheduledHtml}
    </div>`;
}

export function renderDashboardView(allTasks, state, nowInfo) {
  const scoped = state.activeSphere === 'Усі'
    ? allTasks
    : allTasks.filter((t) => t.sphere === state.activeSphere);

  const total = scoped.length;
  const doneCount = scoped.filter((t) => t.done).length;
  const active = scoped.filter((t) => !t.done);
  const todayCount = active.filter((t) => t.deadline === nowInfo.date).length;
  const overdueCount = active.filter((t) => isTaskOverdue(t, nowInfo)).length;
  const progressPct = total > 0 ? Math.round((doneCount / total) * 100) : 0;

  const sphereNames = ['Крипта', 'Навчання', 'Життя'];
  const sphereCardsHtml = sphereNames.map((sp, idx) => {
    const spAll = allTasks.filter((t) => t.sphere === sp);
    const spDone = spAll.filter((t) => t.done).length;
    const spActive = spAll.length - spDone;
    const spOverdue = spAll.filter((t) => isTaskOverdue(t, nowInfo)).length;
    const spPct = spAll.length > 0 ? Math.round((spDone / spAll.length) * 100) : 0;
    return `
      <div class="dash-card dash-sphere-card" data-action="jump-sphere" data-sphere="${escapeHtml(sp)}" role="button" tabindex="0">
        <div class="dash-sphere-body">
          <div class="dash-sphere-info">
            <div class="dash-card-top">
              <span class="badge badge-sphere" data-sphere="${escapeHtml(sp)}">${escapeHtml(sp)}</span>
              <strong class="dash-pct">${spPct}%</strong>
            </div>
            <div class="dash-sphere-nums">
              <span>Активні: <strong>${spActive}</strong></span>
              <span>Виконано: <strong>${spDone}</strong></span>
              ${spOverdue > 0 ? `<span class="dash-warn">Прострочено: ${spOverdue}</span>` : ''}
            </div>
          </div>
          <div class="dash-sphere-orb" data-sphere="${escapeHtml(sp)}">${renderSphereOrbSvg(sp, { total: spAll.length, active: spActive, pct: spPct, idx, idPrefix: 'dorb' })}</div>
        </div>
        <progress class="dash-progress" data-sphere-prog="${escapeHtml(sp)}" value="${spPct}" max="100"></progress>
      </div>`;
  }).join('');

  const statusRowsHtml = STATUS_COLUMNS.map((st) => {
    const cnt = scoped.filter((t) => t.status === st).length;
    const pct = total > 0 ? Math.round((cnt / total) * 100) : 0;
    return `
      <div class="dash-bar-row">
        <div class="dash-bar-meta">
          <span><span class="col-dot" data-col-dot="${escapeHtml(st)}"></span> ${escapeHtml(st)}</span>
          <strong>${cnt}</strong>
        </div>
        <progress class="dash-progress" value="${pct}" max="100"></progress>
      </div>`;
  }).join('');

  const upcoming = active
    .filter((t) => Boolean(t.deadline))
    .sort((a, b) => (a.deadline + (a.time || '99:99')).localeCompare(b.deadline + (b.time || '99:99')))
    .slice(0, 6);

  const upcomingHtml = upcoming.length
    ? upcoming.map((t) => {
      const dl = getDeadlineInfo(t, nowInfo);
      const cls = dl.overdue ? ' is-overdue' : dl.urgent ? ' is-urgent' : '';
      return `
        <button type="button" class="dash-upcoming-item" data-action="open-task" data-row="${t.row}">
          <span class="badge badge-sphere" data-sphere="${escapeHtml(t.sphere)}">${escapeHtml(t.sphere)}</span>
          <span class="dash-up-title">${escapeHtml(t.task)}</span>
          <span class="badge badge-deadline${cls}">${escapeHtml(dl.label)}${dl.countdown ? ` · ${escapeHtml(dl.countdown)}` : ''}</span>
        </button>`;
    }).join('')
    : '<p class="dash-empty">Немає активних задач із призначеним дедлайном.</p>';

  const journal = state.journal || createDefaultJournal();
  const archivedTasks = state.archivedTasks || [];
  const dashRange = state.dashRange || '14';
  const dashTagScope = state.dashTagScope || 'all';
  const detailsOpenAttr = (typeof window !== 'undefined' && window.innerWidth <= 720) ? '' : ' open';

  return `
    <div class="dashboard-view">
      ${renderWeeklyReviewCard(state, nowInfo.date)}

      <div class="dash-card dash-hero">
        <div class="dash-hero-head">
          <div>
            <span class="dash-eyebrow">Загальний прогрес (разом з Архівом: ${archivedTasks.length})</span>
            <h2 class="dash-hero-val">${progressPct}% <small>виконано (${doneCount} з ${total})</small></h2>
          </div>
          <div class="dash-kpis">
            <div class="dash-kpi"><span>Активні</span><strong>${active.length}</strong></div>
            <div class="dash-kpi is-sky"><span>На сьогодні</span><strong>${todayCount}</strong></div>
            <div class="dash-kpi${overdueCount > 0 ? ' is-danger' : ''}"><span>Прострочено</span><strong>${overdueCount}</strong></div>
            <div class="dash-kpi is-green"><span>Виконано</span><strong>${doneCount}</strong></div>
          </div>
        </div>
        <progress class="dash-progress is-large" value="${progressPct}" max="100"></progress>
      </div>

      ${renderJournalTrendCard(journal, nowInfo.date, dashRange)}

      <div class="dash-spheres-grid">${sphereCardsHtml}</div>

      <details class="dash-more-details"${detailsOpenAttr}>
        <summary class="dash-more-summary">
          <span>Детальна аналітика (теги, воронка, рекорди, місяці)</span>
          <span class="dash-more-chev" aria-hidden="true">▾</span>
        </summary>
        <div class="dash-more-body">
          <div class="dash-bottom-grid">
            ${renderTagDonutCard(allTasks, archivedTasks, nowInfo.date, dashTagScope)}
            <div class="dash-card">
              <h3 class="dash-section-title">Воронка статусів</h3>
              <div class="dash-bars">${statusRowsHtml}</div>
            </div>
          </div>

          ${renderRecordsAndExtremesCard(journal, allTasks, archivedTasks)}

          <div class="dash-bottom-grid">
            ${renderMonthlySummaryCard(journal, allTasks, archivedTasks, nowInfo.date)}
            <div class="dash-card">
              <h3 class="dash-section-title">Найближчі та прострочені дедлайни</h3>
              <div class="dash-upcoming-list">${upcomingHtml}</div>
            </div>
          </div>
        </div>
      </details>
    </div>`;
}
