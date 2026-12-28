import {
  STATUS_COLUMNS,
  SPHERES,
  escapeHtml,
  safeSheetUrl,
  renderRichText,
  getTodayLocal,
  getOffsetDateStr,
  isTaskOverdue,
  getDeadlineInfo,
  normalizeStatus,
  sortColumnTasks,
  COLUMN_COLLAPSE_LIMIT,
  COLUMN_COLLAPSE_THRESHOLD
} from './utils.js';
import { parseTaskMeta, formatRepeatBadge } from './notes-meta.js';
import { STAT_MAP } from './kovcheg-store.js';
import { hasValidConfig } from './api.js';
import { renderCalendarView, renderDashboardView } from './views.js';
import { renderDayView, renderFocusBanner } from './day-view.js';
import { renderRulesView } from './rules-view.js';
import { renderPlanningView } from './planning-view.js';
import { renderKovchegView } from './kovcheg-view.js';
import { mountKovcheg3d, cleanupKovcheg3d } from './kovcheg-3d.js';
import { setArkWorldSelectionHandler } from './ark-scene.js';
import { updateSidebarArkBadge } from './kovcheg-bridge.js';
import { computeTaskXpPreview, renderStarlightChecklist, renderBoardOrbsStrip, updateTopbarXpPill } from './grimoire-ui.js';
import { syncMobileChrome } from './mobile-ux.js';

const $ = (id) => document.getElementById(id);

export function setSyncIndicator(mode, title) {
  const dot = $('syncDot');
  if (!dot) return;
  dot.className = 'sync-dot' + (mode ? ` is-${mode}` : '');
  if (title) dot.title = title;
  $('btnRefresh')?.classList.toggle('is-spinning', mode === 'syncing');
}

export function updateLastSyncText(lastSyncAt) {
  const el = $('lastSyncLabel');
  if (!el) return;
  if (!lastSyncAt) {
    el.textContent = 'Не синхронізовано';
    return;
  }
  const dt = new Date(lastSyncAt);
  el.textContent = `Оновлено о ${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
}

export function updatePendingBadge(count, isBlocked = false) {
  const badge = $('pendingBadge');
  if (!badge) return;
  const shouldShow = count > 0 && (isBlocked || !navigator.onLine);
  badge.hidden = !shouldShow;
  if (shouldShow) badge.textContent = `У черзі: ${count}`;
}

export function showToast(message, kind = '', actionOpts = null) {
  const stack = $('toastStack');
  if (!stack) return;
  const item = document.createElement('div');
  item.className = 'toast' + (kind ? ` is-${kind}` : '') + (actionOpts ? ' has-action' : '');

  const textSpan = document.createElement('span');
  textSpan.className = 'toast-text';
  textSpan.textContent = message;
  item.appendChild(textSpan);

  let timer = null;
  const dismiss = () => {
    if (timer) clearTimeout(timer);
    item.remove();
  };

  if (actionOpts && actionOpts.label && typeof actionOpts.onClick === 'function') {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'toast-action';
    btn.textContent = actionOpts.label;
    btn.addEventListener('click', () => {
      dismiss();
      actionOpts.onClick();
    });
    item.appendChild(btn);
  }

  stack.appendChild(item);
  const delay = Number(actionOpts?.durationMs) > 0 ? Number(actionOpts.durationMs) : (actionOpts ? 4200 : 3200);
  timer = setTimeout(dismiss, delay);
}

export function openModal(id) {
  const el = $(id);
  if (!el) return;
  el.hidden = false;
  requestAnimationFrame(() => el.classList.add('is-open'));
}

export function closeModal(id, onAfterClose) {
  const el = $(id);
  if (!el) return;
  el.classList.remove('is-open');
  el.hidden = true;
  if (onAfterClose) onAfterClose();
}

function matchesMetaFilter(task, meta, filterKey, nowInfo, weekEnd) {
  if (!filterKey || filterKey === 'all') return true;
  if (filterKey === 'has_deadline') return Boolean(task.deadline);
  if (filterKey === 'no_deadline') return !task.deadline;
  if (filterKey === 'week') return !task.done && Boolean(task.deadline) && task.deadline >= nowInfo.date && task.deadline <= weekEnd;
  if (filterKey === 'has_checklist') return meta.checklist.length > 0;
  if (filterKey === 'has_notes') return Boolean(meta.cleanNotes);
  if (filterKey === 'pinned') return Boolean(meta.pinned);
  if (filterKey === 'repeat') return Boolean(meta.repeat && meta.repeat.type !== 'none');
  if (filterKey === 'active_only') return !task.done;
  if (filterKey === 'done_only') return Boolean(task.done);
  return true;
}

function matchesSearchAndFilters(task, meta, state, nowInfo, weekEnd) {
  if (state.activePriority !== 'Усі' && task.priority !== state.activePriority) return false;
  if (state.activeTag) {
    const hasTag = meta.tags.some((t) => t.toLowerCase() === state.activeTag.toLowerCase());
    if (!hasTag) return false;
  }
  if (state.quickFilter === 'today' && (task.done || task.deadline !== nowInfo.date)) return false;
  if (state.quickFilter === 'overdue' && !isTaskOverdue(task, nowInfo)) return false;
  if (!matchesMetaFilter(task, meta, state.activeMetaFilter, nowInfo, weekEnd)) return false;

  if (!state.searchQuery) return true;
  const q = state.searchQuery.toLowerCase();
  return (
    String(task.task || '').toLowerCase().includes(q) ||
    String(task.notes || '').toLowerCase().includes(q) ||
    String(task.sphere || '').toLowerCase().includes(q) ||
    String(task.priority || '').toLowerCase().includes(q)
  );
}

function renderSkeletonColumn(status, isActive) {
  return `
    <section class="column${isActive ? ' is-active' : ''}" data-column="${escapeHtml(status)}">
      <div class="column-head">
        <h2 class="column-title"><span class="col-dot" data-col-dot="${escapeHtml(status)}"></span>${escapeHtml(status)}</h2>
        <span class="tab-badge">—</span>
      </div>
      <div class="task-list">
        <div class="skeleton-card"></div>
        <div class="skeleton-card is-short"></div>
      </div>
    </section>`;
}

function renderEmptyColumn(status, state) {
  if (!hasValidConfig(state.config)) {
    return `<div class="empty-state"><p>Таблицю ще не підключено.</p><button type="button" class="btn btn-secondary" data-action="open-settings">Підключити</button></div>`;
  }
  if (state.searchQuery || state.quickFilter !== 'all' || state.activePriority !== 'Усі' || state.activeMetaFilter !== 'all' || state.activeTag) {
    return `<div class="empty-state"><p>За фільтром задач немає.</p><button type="button" class="btn btn-ghost" data-action="reset-filters">Скинути фільтри</button></div>`;
  }
  const text = status === 'Готово' ? 'Виконаних задач ще немає.' : 'Карток поки немає.';
  return `<div class="empty-state is-compact"><p>${text}</p></div>`;
}

function renderInlineAddComposer(status) {
  if (status === 'Готово') return '';
  return `
    <form class="inline-add-form" data-inline-status="${escapeHtml(status)}">
      <input type="text" class="inline-add-input" name="quickTitle" placeholder="+ Додати картку..." autocomplete="off" aria-label="Швидко додати картку у ${escapeHtml(status)}">
      <button type="submit" class="inline-add-btn">Додати</button>
    </form>`;
}

function renderTaskCard(task, meta, nowInfo, kovcheg = null, activeSphere = 'Усі', journal = null) {
  const dl = getDeadlineInfo(task, nowInfo);
  const dlCls = dl.overdue ? ' is-overdue' : dl.urgent ? ' is-urgent' : dl.isToday ? ' is-today' : '';
  const dlHtml = dl.label
    ? `<span class="badge badge-deadline${dlCls}">${escapeHtml(dl.label)}${dl.countdown ? ` · ${escapeHtml(dl.countdown)}` : ''}</span>`
    : '';

  const repText = formatRepeatBadge(meta.repeat);
  const repHtml = repText ? `<span class="badge badge-repeat" title="Повторювана задача">↻ ${escapeHtml(repText)}</span>` : '';
  const starInfo = meta.starLink && STAT_MAP[meta.starLink.stat] ? STAT_MAP[meta.starLink.stat] : null;
  const starHtml = starInfo
    ? `<button type="button" class="badge badge-star-link" data-action="jump-star" data-stat="${escapeHtml(meta.starLink.stat)}" data-horizon="${escapeHtml(meta.starLink.horizon)}" data-goal-id="${escapeHtml(meta.starLink.goalId)}" style="--star-c:${escapeHtml(starInfo.color)}" title="Відкрити зірку в Мапі 8 сфер">✦ ${escapeHtml(starInfo.short)} · ${escapeHtml(meta.starLink.horizon)}</button>`
    : '';

  const totalChecks = meta.checklist.length;
  const doneChecks = meta.checklist.filter((c) => c.done).length;
  const checklistHtml = renderStarlightChecklist(doneChecks, totalChecks);
  const xpPreview = !task.done ? computeTaskXpPreview(task, kovcheg, journal, nowInfo.date) : null;
  const xpHtml = xpPreview
    ? `<span class="badge badge-xp" style="--xp-c:${escapeHtml(xpPreview.color)}" title="Нагорода за виконання">+${xpPreview.xp} XP</span>`
    : '';
  const prioStarHtml = !task.done && task.priority !== 'Низький'
    ? `<span class="card-prio-star" data-prio="${escapeHtml(task.priority)}" aria-hidden="true">✦</span>`
    : '';

  // Окремі теги (які не були прямо в реченні cleanNotes) + кнопка 1-клік копії для числових #кодів
  const inlineSet = new Set((meta.cleanNotes.match(/#[a-zA-Zа-яА-ЯіїєґІЇЄҐ0-9_-]{1,28}/g) || []).map((x) => x.toLowerCase()));
  const standaloneTags = meta.tags.filter((t) => !inlineSet.has(t.toLowerCase()));
  const tagsHtml = standaloneTags.map((tag) => {
    const isCode = /^#\d+$/.test(tag);
    const copyBtn = isCode
      ? `<button type="button" class="tag-copy-btn" data-action="copy-code" data-code="${escapeHtml(tag.slice(1))}" title="Скопіювати код ${escapeHtml(tag.slice(1))}">⧉</button>`
      : '';
    return `<span class="tag-chip-wrap"><button type="button" class="tag-chip" data-action="tag-click" data-tag="${escapeHtml(tag)}">${escapeHtml(tag)}</button>${copyBtn}</span>`;
  }).join('');

  const opts = STATUS_COLUMNS.map(
    (st) => `<option value="${escapeHtml(st)}"${st === task.status ? ' selected' : ''}>${escapeHtml(st)}</option>`
  ).join('');
  const calSyncedHtml = task.inCalendar
    ? `<span class="cal-synced" title="Додано в Google Календар" aria-label="Додано в Google Календар"><svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="2.2" y="3.2" width="11.6" height="10.6" rx="2"/><path d="M5.2 2v2.4M10.8 2v2.4M2.2 6.5h11.6M5.5 9.8l1.7 1.7 3.3-3.3"/></svg></span>`
    : '';
  const sphereHtml = activeSphere === 'Усі'
    ? `<span class="badge badge-sphere" data-sphere="${escapeHtml(task.sphere)}">${escapeHtml(task.sphere)}</span>`
    : '';
  const calBtnHtml = !task.inCalendar
    ? `<button type="button" class="cal-btn" data-action="sync-cal" data-row="${task.row}" title="Додати в Google Календар">+ Календар</button>`
    : '';

  const isFocus = task.status === 'Фокус';
  const focusBtnHtml = !task.done
    ? `<button type="button" class="card-focus-btn${isFocus ? ' is-active' : ''}" data-action="quick-focus" data-row="${task.row}" data-next-status="${isFocus ? 'Short' : 'Фокус'}" title="${isFocus ? 'Прибрати з Фокусу в Short' : 'Взяти у Фокус'}" aria-label="${isFocus ? 'Прибрати з Фокусу' : 'Взяти у Фокус'}">✦</button>`
    : '';
  const notesHtml = meta.cleanNotes ? `<p class="task-notes">${renderRichText(meta.cleanNotes)}</p>` : '';
  const cardStateCls = [
    task.done ? ' is-done' : '',
    dl.overdue ? ' is-overdue-card' : dl.urgent ? ' is-urgent-card' : '',
    meta.pinned && !task.done ? ' is-pinned' : ''
  ].join('');

  const dragAttr = window.innerWidth > 720 ? ' draggable="true"' : '';
  return `
    <article class="task-card${cardStateCls}"${dragAttr} data-row="${task.row}" data-priority="${escapeHtml(task.priority)}" data-sphere="${escapeHtml(task.sphere)}" data-status="${escapeHtml(task.status)}">
      <button type="button" class="task-check" data-action="toggle-done" data-row="${task.row}" aria-label="Перемкнути виконання">
        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5l3.2 3.2L13 4.5"/></svg>
      </button>
      <div class="task-main">
        <div class="task-title-row">
          <h3 class="task-title">${escapeHtml(task.task)}</h3>
          <div class="card-head-actions">
            ${prioStarHtml}
            ${!task.done ? `<button type="button" class="pin-btn${meta.pinned ? ' is-active' : ''}" data-action="toggle-pin" data-row="${task.row}" title="${meta.pinned ? 'Відкріпити згори' : 'Закріпити згори колонки'}" aria-label="Закріпити">
              <svg viewBox="0 0 16 16" width="13" height="13" fill="${meta.pinned ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.6"><path d="M9.8 2.2l4 4-1.6 1.6-.9-.9-2.5 2.5.4 2.6-1.2 1.2L5.2 10.4 2.2 13.4l-.6-.6 3-3L1.8 7l1.2-1.2 2.6.4 2.5-2.5-.9-.9 1.6-1.6z"/></svg>
            </button>` : ''}
            <button type="button" class="card-del-btn" data-action="quick-delete" data-row="${task.row}" title="Видалити задачу" aria-label="Видалити задачу">
              <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M2.5 4.2h11M6 4.2V2.8h4v1.4M4.5 4.2l.6 8.5a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8.5"/>
              </svg>
            </button>
          </div>
        </div>
        ${notesHtml}
        ${checklistHtml}
        ${tagsHtml ? `<div class="card-tags-row">${tagsHtml}</div>` : ''}
        <div class="task-meta">
          ${xpHtml}
          ${sphereHtml}
          ${starHtml}
          ${dlHtml}
          ${repHtml}
          ${calSyncedHtml}
          <div class="card-actions-inline">
            ${calBtnHtml}
            ${focusBtnHtml}
            <label class="status-quick" title="Змінити статус">
              <span class="status-quick-label">${escapeHtml(task.status)}<svg viewBox="0 0 12 12" width="10" height="10" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M3 4.5l3 3 3-3"/></svg></span>
              <select data-action="quick-status" data-row="${task.row}" aria-label="Статус задачі">${opts}</select>
            </label>
          </div>
        </div>
      </div>
    </article>`;
}

export function renderAll(state) {
  const nowInfo = getTodayLocal();
  const metaMap = new Map();
  for (const t of state.tasks) metaMap.set(t.row, parseTaskMeta(t.notes));

  const sphereCounts = {};
  for (const sp of SPHERES) {
    const count = state.tasks.filter((t) => !t.done && (sp === 'Усі' || t.sphere === sp)).length;
    sphereCounts[sp] = count;
    const badge = document.querySelector(`[data-sphere-count="${sp}"]`);
    if (badge) badge.textContent = String(count);
  }

  document.querySelectorAll('#sphereBar .chip').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.sphere === state.activeSphere);
  });

  document.querySelectorAll('#viewSwitcher .view-tab').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.view === state.activeView);
  });

  const sheetHref = safeSheetUrl(state.config.sheetUrl);
  const sheetBtn = $('btnOpenSheet');
  if (sheetBtn) {
    sheetBtn.hidden = !sheetHref;
    if (sheetHref) sheetBtn.href = sheetHref;
  }

  const fxBtn = $('btnFxMode');
  if (fxBtn) {
    fxBtn.textContent = state.prefs.fx3d ? 'FX 3D' : 'FX Eco';
    fxBtn.classList.toggle('is-active', Boolean(state.prefs.fx3d));
  }

  const tagFilterEl = $('activeTagChip');
  if (tagFilterEl) {
    tagFilterEl.hidden = !state.activeTag;
    if (state.activeTag) $('activeTagLabel').textContent = state.activeTag;
  }

  const normalizedTasks = state.tasks.map((t) => ({ ...t, status: normalizeStatus(t.status, t.done ? 'Готово' : 'Sort') }));
  const bySphere = state.activeSphere === 'Усі'
    ? normalizedTasks
    : normalizedTasks.filter((t) => t.sphere === state.activeSphere);

  const active = bySphere.filter((t) => !t.done);
  const todayCount = active.filter((t) => t.deadline === nowInfo.date).length;
  const overdueCount = active.filter((t) => isTaskOverdue(t, nowInfo)).length;

  $('statActive').textContent = String(active.length);
  $('statToday').textContent = String(todayCount);
  $('statOverdue').textContent = String(overdueCount);

  $('statTodayPill').classList.toggle('is-filter-active', state.quickFilter === 'today');
  $('statOverduePill').classList.toggle('has-overdue', overdueCount > 0);
  $('statOverduePill').classList.toggle('is-filter-active', state.quickFilter === 'overdue');

  const clearBtn = $('btnClearSearch');
  if (clearBtn) clearBtn.hidden = !state.searchQuery;

  const prioEl = $('filterPriority');
  if (prioEl) {
    prioEl.value = state.activePriority;
    prioEl.classList.toggle('is-filtered', state.activePriority !== 'Усі');
  }
  const metaEl = $('filterMeta');
  if (metaEl) {
    metaEl.value = state.activeMetaFilter || 'all';
    metaEl.classList.toggle('is-filtered', Boolean(state.activeMetaFilter && state.activeMetaFilter !== 'all'));
  }
  const sortEl = $('sortTasks');
  if (sortEl) {
    sortEl.value = state.sortBy || 'default';
    sortEl.classList.toggle('is-filtered', Boolean(state.sortBy && state.sortBy !== 'default'));
  }

  const weekEnd = getOffsetDateStr(6);
  const filtered = bySphere.filter((t) => matchesSearchAndFilters(t, metaMap.get(t.row), state, nowInfo, weekEnd));

  // Мобільні вкладки статусу та панель фільтрів
  document.querySelector('.controls-row')?.classList.toggle('is-view-hidden', state.activeView === 'day' || state.activeView === 'rules' || state.activeView === 'planning' || state.activeView === 'kovcheg');
  $('statusTabs').classList.toggle('is-view-hidden', state.activeView !== 'board');
  document.querySelectorAll('#statusTabs .status-tab').forEach((tab) => {
    const st = tab.dataset.status;
    tab.classList.toggle('is-active', st === state.activeStatus);
    const countEl = tab.querySelector('[data-status-count]');
    if (countEl) countEl.textContent = String(filtered.filter((t) => t.status === st).length);
  });

  updatePendingBadge(state.pendingQueue.length, state.queueBlocked);

  const bannerSlot = $('focusBannerSlot');
  if (bannerSlot) {
    bannerSlot.hidden = state.activeView !== 'board';
    if (state.activeView === 'board') bannerSlot.innerHTML = renderFocusBanner(state, nowInfo);
  }
  const orbsSlot = $('boardOrbsSlot');
  if (orbsSlot) {
    orbsSlot.hidden = state.activeView !== 'board';
    if (state.activeView === 'board') orbsSlot.innerHTML = renderBoardOrbsStrip(state, nowInfo);
  }
  updateTopbarXpPill(state.kovcheg);

  syncMobileChrome(state, {
    activeCount: active.length,
    todayCount,
    overdueCount,
    filteredCount: filtered.length,
    sphereCounts
  });

  const board = $('board');
  board.dataset.viewMode = state.activeView;

  if (state.activeView === 'day') {
    board.innerHTML = renderDayView(state, nowInfo);
    return;
  }
  if (state.activeView === 'rules') {
    board.innerHTML = renderRulesView(state, nowInfo);
    return;
  }
  updateSidebarArkBadge(state, nowInfo);
  if (state.activeView === 'planning') {
    board.innerHTML = renderPlanningView(state);
    return;
  }
  if (state.activeView === 'calendar') {
    board.innerHTML = renderCalendarView(filtered, state, nowInfo);
    return;
  }
  if (state.activeView === 'dashboard') {
    board.innerHTML = renderDashboardView(normalizedTasks, state, nowInfo);
    return;
  }
  if (state.activeView === 'kovcheg') {
    board.innerHTML = renderKovchegView(state, nowInfo);
    const onPick = (statKey) => {
      board.querySelector(`[data-action="kov-select-stat"][data-stat="${statKey}"]`)?.click();
    };
    setArkWorldSelectionHandler(onPick);
    mountKovcheg3d(board, state, onPick);
    return;
  }
  setArkWorldSelectionHandler(null);
  cleanupKovcheg3d();

  if (state.isInitialLoading && state.tasks.length === 0) {
    board.innerHTML = STATUS_COLUMNS.map((st) => renderSkeletonColumn(st, st === state.activeStatus)).join('');
    return;
  }

  board.innerHTML = STATUS_COLUMNS.map((status) => {
    const colTasks = sortColumnTasks(
      filtered.filter((t) => t.status === status),
      status,
      (t) => metaMap.get(t.row),
      state.sortBy || 'default'
    );
    const isDoneCol = status === 'Готово';
    const canCollapse = !isDoneCol && !state.searchQuery && colTasks.length > COLUMN_COLLAPSE_THRESHOLD;
    const isExpanded = Boolean(state.expandedColumns?.[status]);
    const visibleTasks = (canCollapse && !isExpanded) ? colTasks.slice(0, COLUMN_COLLAPSE_LIMIT) : colTasks;
    const hiddenCount = colTasks.length - visibleTasks.length;
    const collapseBtnHtml = canCollapse
      ? `<button type="button" class="col-more-btn${isExpanded ? ' is-expanded' : ''}" data-action="toggle-col-expand" data-status="${escapeHtml(status)}">${isExpanded ? `Згорнути (${colTasks.length})` : `Показати ще ${hiddenCount}`}</button>`
      : '';
    const cardsHtml = visibleTasks.length
      ? `<div class="task-list">${visibleTasks.map((t) => renderTaskCard(t, metaMap.get(t.row), nowInfo, state.kovcheg, state.activeSphere, state.journal)).join('')}${collapseBtnHtml}</div>`
      : renderEmptyColumn(status, state);
    const doneDrawerCls = isDoneCol ? ` column-done-drawer${state.showDoneDesktop ? '' : ' is-collapsed'}` : '';
    const mobileDoneBar = isDoneCol && colTasks.length > 0
      ? `<div class="mobile-done-bar"><button type="button" class="btn btn-secondary btn-full col-head-btn is-archive" data-action="archive-done">Перенести виконані в Архів (${colTasks.length})</button></div>`
      : '';
    const headAction = isDoneCol
      ? `<div class="col-done-actions">
          <button type="button" class="col-head-btn" data-action="toggle-done-drawer">${state.showDoneDesktop ? 'Згорнути' : 'Показати'}</button>
          ${colTasks.length > 0 ? `<button type="button" class="col-head-btn is-archive" data-action="archive-done" title="Перенести виконані в аркуш «Архів»">Архів (${colTasks.length})</button>` : ''}
        </div>`
      : `<button type="button" class="col-head-btn" data-action="focus-inline-add" data-status="${escapeHtml(status)}" title="Швидко додати картку">+</button>`;

    return `
      <section class="column${status === state.activeStatus ? ' is-active' : ''}${doneDrawerCls}" data-column="${escapeHtml(status)}" data-drop-status="${escapeHtml(status)}">
        <div class="column-head">
          <h2 class="column-title">
            <span class="col-dot" data-col-dot="${escapeHtml(status)}"></span>
            <span>${escapeHtml(status)}</span>
            <span class="tab-badge">${colTasks.length}</span>
          </h2>
          ${headAction}
        </div>
        ${mobileDoneBar}
        ${cardsHtml}
        ${renderInlineAddComposer(status)}
      </section>`;
  }).join('');
}
