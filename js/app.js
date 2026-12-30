import {
  STORAGE_CONFIG, STORAGE_CACHE, STORAGE_PREFS, STORAGE_JOURNAL,
  loadJson, saveJson, safeSheetUrl, copyToClipboard, getTodayLocal,
  getOffsetDateStr, normalizeStatus, reconcileClientDoneStatus
} from './utils.js';
import { normalizeJournal, createDayEventController } from './day-view.js';
import { STORAGE_RULES, normalizeRules, syncRulesToJournalHabits, migrateLegacyHabitsToRules } from './rules-store.js';
import { createRulesController } from './rules-view.js';
import { STORAGE_PLANNING, normalizePlanningState } from './planning-store.js';
import { createPlanningController } from './planning-view.js';
import { STORAGE_KOVCHEG, normalizeKovchegState, mergeKovchegState } from './kovcheg-store.js';
import { createKovchegController } from './kovcheg-view.js';
import { parseTaskMeta, serializeTaskMeta } from './notes-meta.js';
import { audioFx, initTactile3D } from './fx.js';
import { initTimersDock } from './timers-dock.js';
import { apiListTasks, hasValidConfig, loadPendingQueue, enqueueOfflineOrSend, flushQueue } from './api.js';
import { handleCalendarAction } from './views.js';
import { setSyncIndicator, updateLastSyncText, showToast, openModal, closeModal, renderAll } from './ui.js';
import { initMobileUx, clearFilterKey } from './mobile-ux.js';
import { initPwaTools, updateOfflineIndicator } from './pwa-tools.js';
import { initVoice, openAiAssistant, closeVoiceModal } from './voice.js';
import { setBotSkin } from './voice-bot.js';
import { initBotRoam, refreshBotRadar, pulseBotMood, isBotRadarOpen, closeBotRadar } from './bot-roam.js';
import { initAiStickies, updateVoiceFabBadge } from './ai-companion.js';
import { initModals, openTaskModal, openSettingsModal, deleteTaskWithUndo, resetDeleteConfirm, resetLogoutConfirm } from './modals.js';
import { initBoardDragDrop, initModalOrderControls } from './reorder.js';
import { parseQuickTaskInput } from './quick-parser.js';
import { initCommandPalette, isCommandPaletteOpen, closeCommandPalette } from './command-palette.js';
import { rescheduleOverdueToToday } from './day-timeline.js';
import { initStealthShell, syncStealthShell, getInitialView } from './stealth-shell.js';
import { bindBoardOrbsSlot } from './grimoire-ui.js';
import { createWeeklyReviewController } from './weekly-review.js';
import { makeUndoToast, popUndo, subscribeUndo } from './undo-stack.js';
const $ = (id) => document.getElementById(id);
const nowInit = new Date();
const initViewParam = new URLSearchParams(window.location.search).get('view');

const state = {
  config: loadJson(STORAGE_CONFIG, { url: '', pin: '', sheetUrl: '' }),
  prefs: loadJson(STORAGE_PREFS, { soundEnabled: true, fx3d: true, botSkin: 'svg', botCompanion: true }),
  tasks: [],
  archivedTasks: [],
  pendingQueue: loadPendingQueue(),
  lastSyncAt: null,
  hasGeminiKey: false,
  aiMemories: [],
  telegram: { hasToken: false, chatId: '', enabled: false },
  obsidian: null,
  isInitialLoading: false,
  activeView: getInitialView(initViewParam),
  activeSphere: 'Усі',
  activePriority: 'Усі',
  activeMetaFilter: 'all',
  sortBy: 'default',
  activeTag: '',
  activeStatus: 'Фокус',
  showDoneDesktop: false,
  expandedColumns: {},
  calYear: nowInit.getFullYear(),
  calMonth: nowInit.getMonth(),
  calSelectedDate: getTodayLocal().date,
  journal: normalizeJournal(loadJson(STORAGE_JOURNAL, null)),
  rules: normalizeRules(loadJson(STORAGE_RULES, null)),
  planning: normalizePlanningState(loadJson(STORAGE_PLANNING, null)),
  planningUi: { stage: 'active', sphere: 'Усі', query: '', draftText: '', draftSphere: '', promoteCol: 'Sort', loading: false, composing: false, busyId: '', editingId: '', deleteConfirmId: '' },
  kovcheg: normalizeKovchegState(loadJson(STORAGE_KOVCHEG, null)),
  kovchegUi: { subtab: 'map', selectedStat: 'finance', selectedHorizon: '6m', inspectorCollapsed: true, horizonPickerOpen: false, aiBusyStat: '' },
  rulesCategory: 'Усі', rulesType: 'Усі', rulesStatus: 'active', rulesAddingCat: false,
  dayDate: getTodayLocal().date, dayEditHabits: false, mobileDayOpen: { month: false, matrix: false, history: false },
  dashRange: '14', dashTagScope: 'all', quickFilter: 'all', searchQuery: '', editingRow: null, modalChecklist: [],
  deleteConfirmTimer: null, logoutConfirmTimer: null, archiveConfirmTimer: null, inFlightCount: 0, queueBlocked: false
};

let tempRowSeq = -1, dayCtrlRef = null, planCtrlRef = null, kovCtrlRef = null, deferredRender = false;
const pendingDeleteTimers = new Map();

const saveCache = () => saveJson(STORAGE_CACHE, { tasks: state.tasks, archivedTasks: state.archivedTasks, lastSyncAt: state.lastSyncAt, hasGeminiKey: state.hasGeminiKey, aiMemories: state.aiMemories, telegram: state.telegram, obsidian: state.obsidian });
const saveJournalCache = () => saveJson(STORAGE_JOURNAL, state.journal);
const saveRulesCache = () => saveJson(STORAGE_RULES, state.rules);
const savePlanningCache = () => saveJson(STORAGE_PLANNING, state.planning);
const saveKovchegCache = () => saveJson(STORAGE_KOVCHEG, state.kovcheg);
const render = () => { renderAll(state); updateVoiceFabBadge(state); refreshBotRadar(state); syncStealthShell(state); kovCtrlRef?.afterRender?.(); if (state.activeView === 'planning') { planCtrlRef?.loadFromServer(false); planCtrlRef?.afterRender?.(); } };
const isEditingInBoard = () => Boolean(document.activeElement && $('board')?.contains(document.activeElement) && document.activeElement.closest('input, textarea, select, [contenteditable="true"]'));
const safeBackgroundRender = () => { if (isEditingInBoard()) { deferredRender = true; return; } deferredRender = false; render(); };
const findTaskByRow = (row) => state.tasks.find((t) => t.row === Number(row));

function updateStoredSheetUrl(nextSheetUrl) {
  const clean = safeSheetUrl(nextSheetUrl);
  if (!clean || state.config.sheetUrl === clean) return;
  state.config.sheetUrl = clean;
  saveJson(STORAGE_CONFIG, state.config);
}

const syncCallbacks = {
  onSyncIndicator: setSyncIndicator,
  onToast: (msg, kind) => showToast(msg, kind),
  onQueueChange: () => updateOfflineIndicator(state),
  onSheetUrl: (url) => updateStoredSheetUrl(url),
  onOfflineQueued: () => {
    setSyncIndicator('error', `Офлайн: у черзі ${state.pendingQueue.length}`);
    showToast('Збережено в офлайн-чергу. Синхронізується при появі мережі.');
  },
  onTasksUpdated: () => {
    saveCache();
    safeBackgroundRender();
    updateLastSyncText(state.lastSyncAt);
  },
  onJournalUpdated: (journal) => {
    const busy = isEditingInBoard() || Boolean(dayCtrlRef?.hasPendingEdits?.());
    if (journal && !busy) state.journal = normalizeJournal(journal);
    saveJournalCache();
    if (!dayCtrlRef?.hasPendingEdits?.()) dayCtrlRef?.setSaveHint?.('Збережено', 'saved');
    if (!busy && state.activeView !== 'day') safeBackgroundRender();
  },
  onArchivedUpdated: (archived) => {
    if (Array.isArray(archived)) { state.archivedTasks = archived; saveCache(); safeBackgroundRender(); }
  },
  onRulesUpdated: (rules) => {
    if (rules) { state.rules = normalizeRules(rules); syncRulesToJournalHabits(state.rules, state.journal); saveRulesCache(); saveJournalCache(); safeBackgroundRender(); }
  },
  onKovchegUpdated: (kov) => {
    if (kov) { state.kovcheg = mergeKovchegState(state.kovcheg, kov); saveKovchegCache(); if (state.activeView === 'kovcheg') safeBackgroundRender(); }
  }
};

const appCtx = { state, saveCache, render, ensureConfigured, refreshFromServer, syncCallbacks, quickChangeStatus, toggleTaskDone, openTask: (t) => openTaskModal(appCtx, t), openAiAssistant, switchView: (v) => { dayCtrlRef?.flush(); state.activeView = v; render(); }, nextTempRow: () => tempRowSeq--, pendingDeleteTimers };

function ensureConfigured() {
  if (hasValidConfig(state.config)) return true;
  openSettingsModal(appCtx);
  showToast('Спочатку підключіть таблицю у налаштуваннях', 'error');
  return false;
}

async function refreshFromServer(silent = false) {
  if (!hasValidConfig(state.config)) {
    openSettingsModal(appCtx);
    return false;
  }
  if (!navigator.onLine) {
    setSyncIndicator('error', 'Офлайн: показано збережений кеш');
    if (!silent) showToast('Офлайн: показано кешовані задачі', 'error');
    return false;
  }

  if (state.pendingQueue.length > 0) await flushQueue(state, syncCallbacks);
  setSyncIndicator('syncing', 'Оновлення даних...');
  try {
    const { tasks: fresh, archived, sheetUrl, hasGeminiKey, aiMemories, telegram, obsidian, journal, rules, kovcheg } = await apiListTasks(state.config);
    if (sheetUrl) updateStoredSheetUrl(sheetUrl);
    state.hasGeminiKey = Boolean(hasGeminiKey);
    if (Array.isArray(aiMemories)) state.aiMemories = aiMemories;
    if (telegram) state.telegram = telegram; if (obsidian) state.obsidian = obsidian; if (obsidian?.journalError) showToast(`Щоденник Obsidian: ${obsidian.journalError}`, 'error');
    state.isInitialLoading = false;
    if (state.inFlightCount === 0 && state.pendingQueue.length === 0) {
      const busy = isEditingInBoard() || Boolean(dayCtrlRef?.hasPendingEdits?.());
      state.tasks = fresh;
      if (Array.isArray(archived)) state.archivedTasks = archived;
      if (journal && !busy) { state.journal = normalizeJournal(journal); saveJournalCache(); }
      if (rules && rules.items?.length) { state.rules = normalizeRules(rules); migrateLegacyHabitsToRules(state.rules, state.journal); syncRulesToJournalHabits(state.rules, state.journal); saveRulesCache(); saveJournalCache(); }
      if (kovcheg) { state.kovcheg = mergeKovchegState(state.kovcheg, kovcheg); saveKovchegCache(); }
      state.lastSyncAt = Date.now();
      saveCache();
      safeBackgroundRender();
    }
    setSyncIndicator('ok', 'Синхронізовано');
    updateLastSyncText(state.lastSyncAt);
    if (!silent) showToast('Список задач оновлено', 'success');
    return true;
  } catch (err) {
    state.isInitialLoading = false;
    safeBackgroundRender();
    setSyncIndicator('error', err.message || 'Помилка з’єднання');
    showToast(err.message || 'Не вдалося завантажити задачі', 'error');
    return false;
  }
}

/* ======================== Операції на дошці ======================== */

function toggleTaskDone(row) {
  if (!ensureConfigured()) return;
  const target = findTaskByRow(row);
  if (!target) return;

  const prevDone = target.done;
  const prevStatus = target.status;
  const expectedTask = target.task;
  const next = reconcileClientDoneStatus(!prevDone, prevStatus, prevDone, prevStatus, 'done');

  target.done = next.done; target.status = next.status; saveCache(); render();
  if (next.done) { audioFx.playSuccess(); pulseBotMood('happy', true); if (!prevDone) kovCtrlRef?.onTaskCompleted(target); }
  else { audioFx.playClick(); if (prevDone) kovCtrlRef?.onTaskUncompleted?.(target); }

  enqueueOfflineOrSend(state, { action: 'update', targetRow: row, expectedTask, fields: { done: next.done } }, syncCallbacks);
  const undoDone = () => {
    const cur = findTaskByRow(row) || state.tasks.find((t) => t.task === expectedTask);
    if (!cur) return;
    cur.done = prevDone; cur.status = prevStatus;
    if (!prevDone) kovCtrlRef?.onTaskUncompleted?.(cur);
    saveCache(); render(); audioFx.playClick();
    enqueueOfflineOrSend(state, { action: 'update', targetRow: cur.row, expectedTask: cur.task, fields: { done: prevDone, status: prevStatus } }, syncCallbacks);
  };
  if (next.done) showToast(`Виконано: ${expectedTask}`, 'success', makeUndoToast(`Виконано: ${expectedTask}`, undoDone));
  else makeUndoToast(`Повернено: ${expectedTask}`, undoDone);
}

function toggleTaskPin(row) {
  if (!ensureConfigured()) return;
  const target = findTaskByRow(row);
  if (!target) return;
  const meta = parseTaskMeta(target.notes);
  meta.pinned = !meta.pinned;
  target.notes = serializeTaskMeta(meta);
  saveCache(); render(); audioFx.playClick();
  enqueueOfflineOrSend(state, { action: 'update', targetRow: row, expectedTask: target.task, fields: { notes: target.notes } }, syncCallbacks);
}

function quickChangeStatus(row, newStatus) {
  if (!ensureConfigured()) return;
  const target = findTaskByRow(row);
  if (!target || target.status === newStatus) return;

  const expectedTask = target.task, prevDone = target.done, prevStatus = target.status;
  const next = reconcileClientDoneStatus(prevDone, newStatus, prevDone, prevStatus, 'status');
  target.done = next.done; target.status = next.status; saveCache(); render();
  if (next.done) { audioFx.playSuccess(); if (!prevDone) kovCtrlRef?.onTaskCompleted(target); }
  else { audioFx.playClick(); if (prevDone) kovCtrlRef?.onTaskUncompleted?.(target); }
  enqueueOfflineOrSend(state, { action: 'update', targetRow: row, expectedTask, fields: { status: next.status } }, syncCallbacks);
  showToast(`Перенесено в «${next.status}»`, 'success', makeUndoToast(`Статус: ${expectedTask}`, () => {
    const cur = findTaskByRow(row) || state.tasks.find((t) => t.task === expectedTask);
    if (!cur) return;
    cur.done = prevDone; cur.status = prevStatus; saveCache(); render(); audioFx.playClick();
    enqueueOfflineOrSend(state, { action: 'update', targetRow: cur.row, expectedTask: cur.task, fields: { done: prevDone, status: prevStatus } }, syncCallbacks);
  }));
}

function handleInlineQuickCreate(status, rawTitle) {
  if (!ensureConfigured()) return;
  const parsed = parseQuickTaskInput(rawTitle, getTodayLocal().date);
  const taskTitle = parsed.task;
  if (!taskTitle) return;

  const sphere = parsed.sphere || (state.activeSphere !== 'Усі' ? state.activeSphere : 'Життя');
  const priority = parsed.priority || (state.activePriority !== 'Усі' ? state.activePriority : 'Середній');
  const extraTag = state.activeTag && !parsed.tags.includes(state.activeTag) ? state.activeTag : '';
  const notes = [parsed.notes, extraTag].filter(Boolean).join(' ').trim();
  const deadline = parsed.deadline || (state.quickFilter === 'today' ? getOffsetDateStr(0) : '');
  const time = parsed.time || '';

  state.tasks.push({ row: tempRowSeq--, done: false, sphere, task: taskTitle, status, priority, deadline, time, notes, inCalendar: false });
  saveCache(); render(); audioFx.playClick();
  document.querySelector(`.inline-add-form[data-inline-status="${CSS.escape(status)}"] .inline-add-input`)?.focus();

  enqueueOfflineOrSend(state, {
    action: 'create',
    fields: { sphere, task: taskTitle, status, priority, deadline, time, notes, addToCalendar: false },
    successText: 'Картку додано'
  }, syncCallbacks);
}

function handleArchiveDoneClick(btnEl) {
  if (!ensureConfigured()) return;
  if (!btnEl.classList.contains('is-confirming')) {
    btnEl.classList.add('is-confirming');
    btnEl.textContent = 'Точно в Архів?';
    if (state.archiveConfirmTimer) clearTimeout(state.archiveConfirmTimer);
    state.archiveConfirmTimer = setTimeout(render, 3200);
    return;
  }
  const doneCount = state.tasks.filter((t) => t.done).length;
  if (!doneCount) return;
  state.tasks = state.tasks.filter((t) => !t.done);
  saveCache(); render(); audioFx.playSuccess();
  enqueueOfflineOrSend(state, { action: 'archiveDone', fields: {}, successText: `Перенесено в аркуш «Архів»: ${doneCount}` }, syncCallbacks);
}

function syncCardToCalendar(row) {
  if (!ensureConfigured()) return;
  const target = findTaskByRow(row);
  if (!target || target.inCalendar) return;
  if (!target.deadline) {
    openTaskModal(appCtx, target, { focusDeadline: true });
    return showToast('Вкажіть дедлайн, щоб додати задачу в Календар', 'error');
  }
  target.inCalendar = true;
  saveCache(); render(); audioFx.playClick();
  enqueueOfflineOrSend(state, { action: 'syncCalendar', targetRow: row, expectedTask: target.task, fields: {}, successText: 'Подію створено в Google Календарі' }, syncCallbacks);
}

/* ======================== Події, DnD та клавіатура ======================== */

function bindEvents() {
  const board = $('board');
  const dayCtrl = (dayCtrlRef = createDayEventController(board, { state, render, syncCallbacks, onToast: showToast, onHabitToggled: (title, id, dt) => kovCtrlRef?.onHabitChecked(title, id, dt), onJournalSaved: (dt, entry) => kovCtrlRef?.onJournalSaved(dt, entry) }));
  const rulesCtrl = createRulesController({ state, render, saveRulesCache, saveJournalCache, enqueueAction: (item) => enqueueOfflineOrSend(state, item, syncCallbacks), showToast, openModal, closeModal, ensureConfigured, audioFx, onHabitToggled: (title, id, dt) => kovCtrlRef?.onHabitChecked(title, id, dt), onRuleMastered: (rule) => kovCtrlRef?.onRuleMastered(rule) });
  const planCtrl = (planCtrlRef = createPlanningController({ state, render, saveCache, savePlanningCache, syncCallbacks, showToast, ensureConfigured, audioFx, nextTempRow: () => tempRowSeq--, onPlanProcessed: (item) => kovCtrlRef?.onPlanProcessed(item), onSendToKovcheg: (goal) => kovCtrlRef?.sendPlanToNavigator(goal) }));
  const kovCtrl = (kovCtrlRef = createKovchegController({ board, state, render, saveCache, saveKovchegCache, saveJournalCache, enqueueAction: (item) => enqueueOfflineOrSend(state, item, syncCallbacks), showToast, audioFx, nextTempRow: () => tempRowSeq--, openTask: (t) => openTaskModal(appCtx, t) }));
  const wrCtrl = createWeeklyReviewController({ state, render, saveCache, enqueueAction: (item) => enqueueOfflineOrSend(state, item, syncCallbacks), showToast, audioFx, nextTempRow: () => tempRowSeq-- }); bindBoardOrbsSlot({ state, render, audioFx });
  board.addEventListener('focusout', () => { if (deferredRender) setTimeout(() => { if (deferredRender && !isEditingInBoard()) { deferredRender = false; render(); } }, 0); });

  $('viewSwitcher').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-view]');
    if (btn) { dayCtrl.flush(); audioFx.playClick(); state.activeView = btn.dataset.view; render(); }
  });
  $('focusBannerSlot')?.addEventListener('click', (e) => {
    const actEl = e.target.closest('[data-action]');
    if (!actEl) return;
    const act = actEl.dataset.action;
    if (act === 'focus-banner-open') {
      state.activeView = 'day'; state.dayDate = getTodayLocal().date; audioFx.playClick(); render();
      $('dayFocusInput')?.focus();
    } else if (act === 'focus-banner-hide' || act === 'focus-banner-show') {
      state.prefs.hideFocusBanner = act === 'focus-banner-hide';
      saveJson(STORAGE_PREFS, state.prefs); render();
    }
  });
  $('sphereBar').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-sphere]');
    if (btn) { audioFx.playClick(); state.activeSphere = btn.dataset.sphere; render(); }
  });
  $('statusTabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-status]');
    if (btn) { audioFx.playClick(); state.activeStatus = btn.dataset.status; render(); }
  });
  $('filterPriority').addEventListener('change', (e) => { state.activePriority = e.target.value; render(); });
  $('filterMeta')?.addEventListener('change', (e) => { state.activeMetaFilter = e.target.value; render(); });
  $('sortTasks')?.addEventListener('change', (e) => { state.sortBy = e.target.value; state.prefs.sortBy = state.sortBy; saveJson(STORAGE_PREFS, state.prefs); render(); });
  $('btnClearTag').addEventListener('click', () => { state.activeTag = ''; render(); });

  const onStat = (q) => {
    const other = state.activeView !== 'board';
    if (other) { dayCtrl.flush(); state.activeView = 'board'; }
    state.quickFilter = q === 'all' ? 'all' : (other || state.quickFilter !== q ? q : 'all');
    audioFx.playClick(); render();
  };
  ['statActivePill:all', 'statTodayPill:today', 'statOverduePill:overdue'].forEach((p) => { const [id, q] = p.split(':'); $(id).addEventListener('click', () => onStat(q)); });

  $('btnFxMode').addEventListener('click', () => {
    state.prefs.fx3d = !state.prefs.fx3d;
    saveJson(STORAGE_PREFS, state.prefs);
    audioFx.playClick();
    render();
  });

  $('fieldSearch').addEventListener('input', (e) => { state.searchQuery = e.target.value.trim(); render(); });
  $('btnClearSearch').addEventListener('click', () => { $('fieldSearch').value = ''; state.searchQuery = ''; render(); $('fieldSearch').focus(); });

  board.addEventListener('submit', (e) => {
    if (rulesCtrl.handleBoardSubmit(e) || planCtrl.handleBoardSubmit(e) || kovCtrl.handleSubmit(e)) return;
    const form = e.target.closest('.inline-add-form');
    if (!form) return;
    e.preventDefault();
    const inp = form.querySelector('.inline-add-input');
    if (inp && inp.value.trim()) handleInlineQuickCreate(form.dataset.inlineStatus, inp.value);
  });

  board.addEventListener('click', async (e) => {
    if (e.target.closest('.note-link') || e.target.closest('.inline-add-form')) return;
    const actEl = e.target.closest('[data-action]');
    if (actEl) {
      e.stopPropagation();
      const act = actEl.dataset.action;
      if (act === 'open-settings') openSettingsModal(appCtx);
      else if (act === 'reset-filters') { clearFilterKey(state, 'filters'); render(); }
      else if (act === 'toggle-col-expand') { state.expandedColumns[actEl.dataset.status] = !state.expandedColumns[actEl.dataset.status]; audioFx.playClick(); render(); }
      else if (act === 'toggle-done') toggleTaskDone(Number(actEl.dataset.row));
      else if (act === 'toggle-pin') toggleTaskPin(Number(actEl.dataset.row));
      else if (act === 'quick-focus') quickChangeStatus(Number(actEl.dataset.row), actEl.dataset.nextStatus || 'Фокус');
      else if (act === 'sync-cal') syncCardToCalendar(Number(actEl.dataset.row));
      else if (act === 'tag-click') { state.activeTag = state.activeTag === actEl.dataset.tag ? '' : actEl.dataset.tag; audioFx.playClick(); render(); }
      else if (act === 'copy-code') { if (await copyToClipboard(actEl.dataset.code)) { audioFx.playClick(); showToast(`Скопійовано: ${actEl.dataset.code}`, 'success'); } }
      else if (act === 'focus-inline-add') board.querySelector(`.inline-add-form[data-inline-status="${CSS.escape(actEl.dataset.status)}"] .inline-add-input`)?.focus();
      else if (act === 'archive-done') handleArchiveDoneClick(actEl);
      else if (act === 'quick-delete') deleteTaskWithUndo(appCtx, Number(actEl.dataset.row));
      else if (act === 'open-task') openTaskModal(appCtx, findTaskByRow(Number(actEl.dataset.row)));
      else if (act === 'add-on-date') openTaskModal(appCtx, null, { defaultDate: actEl.dataset.date });
      else if (act === 'add-on-slot') { openTaskModal(appCtx, null, { defaultDate: actEl.dataset.date }); const ft = $('fieldTime'); if (ft) ft.value = actEl.dataset.time || ''; }
      else if (act === 'carry-overdue-today') rescheduleOverdueToToday({ state, saveCache, render, syncCallbacks, showToast });
      else if (handleCalendarAction(act, actEl, state, getTodayLocal)) { audioFx.playClick(); render(); }
      else if (act === 'jump-sphere') { state.activeSphere = actEl.dataset.sphere; state.activeView = 'board'; audioFx.playClick(); render(); }
      else if (act === 'jump-tag') { state.activeTag = actEl.dataset.tag || ''; state.activeView = 'board'; audioFx.playClick(); render(); }
      else if (act === 'open-kovcheg') { state.activeView = 'kovcheg'; state.kovchegUi.subtab = 'map'; audioFx.playClick(); render(); }
      else if (act === 'open-kovcheg-island') { state.kovcheg.activeIslandId = actEl.dataset.id || ''; state.activeView = 'kovcheg'; state.kovchegUi.subtab = 'map'; audioFx.playClick(); render(); }
      else if (act === 'toggle-done-drawer') { state.showDoneDesktop = !state.showDoneDesktop; audioFx.playClick(); render(); }
      else if (rulesCtrl.handleAction(act, actEl) || planCtrl.handleAction(act, actEl) || kovCtrl.handleAction(act, actEl) || wrCtrl.handleAction(act, actEl)) return;
      else dayCtrl.handleAction(act, actEl);
      return;
    }
    if (e.target.closest('.status-quick')) { e.stopPropagation(); return; }
    const card = e.target.closest('.task-card');
    if (card) openTaskModal(appCtx, findTaskByRow(Number(card.dataset.row)));
  });

  board.addEventListener('change', (e) => {
    if (planCtrl.handleChange(e) || kovCtrl.handleChange(e)) return;
    const select = e.target.closest('[data-action="quick-status"]');
    if (select) { e.stopPropagation(); quickChangeStatus(Number(select.dataset.row), select.value); }
  });
  board.addEventListener('input', (e) => { if (!kovCtrl.handleInput(e)) planCtrl.handleInput(e); });
  board.addEventListener('keydown', (e) => { planCtrl.handleKeydown(e); });

  initBoardDragDrop(board, appCtx);
  initModalOrderControls(appCtx);

  $('btnAdd').addEventListener('click', () => { if (state.activeView === 'planning') { document.querySelector('.plan-composer')?.classList.add('is-expanded'); $('planDraftInput')?.focus(); } else openTaskModal(appCtx, null); });
  $('btnUndo')?.addEventListener('click', () => popUndo());
  subscribeUndo(({ top }) => {
    const b = $('btnUndo'); if (!b) return;
    b.hidden = !top; b.title = top ? `Скасувати: ${top.label} (Ctrl+Z)` : 'Скасувати (Ctrl+Z)';
  });
  $('btnRefresh').addEventListener('click', () => refreshFromServer(false));
  $('btnRefreshMobile')?.addEventListener('click', () => { closeModal('settingsModal', () => resetLogoutConfirm(state)); refreshFromServer(false); });
  document.querySelector('.brand')?.addEventListener('click', () => { if (window.innerWidth <= 720) refreshFromServer(false); });
  $('btnSettings').addEventListener('click', () => openSettingsModal(appCtx));
  initMobileUx({
    state, render, dayCtrl, openModal, closeModal, closeVoiceModal,
    onResetTask: () => resetDeleteConfirm(state), onResetSettings: () => resetLogoutConfirm(state),
    onSortChange: (v) => { state.prefs.sortBy = v; saveJson(STORAGE_PREFS, state.prefs); }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (isCommandPaletteOpen()) return closeCommandPalette();
      if (isBotRadarOpen()) return closeBotRadar();
      if (!$('voiceModal').hidden) return closeVoiceModal();
      if (!$('filterModal').hidden) return closeModal('filterModal');
      if (!$('taskModal').hidden) return closeModal('taskModal', () => resetDeleteConfirm(state));
      if (!$('ruleModal')?.hidden) return rulesCtrl.closeRuleModal();
      if (!$('settingsModal').hidden) return closeModal('settingsModal', () => resetLogoutConfirm(state));
      if (state.activeView === 'planning' && planCtrl.handleEscape?.()) return;
      if (state.activeView === 'kovcheg' && kovCtrl.handleEscape()) return;
      if (state.searchQuery) { $('fieldSearch').value = ''; state.searchQuery = ''; render(); }
      return;
    }
    const tag = document.activeElement?.tagName;
    const isEditable = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || document.activeElement?.isContentEditable;
    const modalOpen = !$('taskModal').hidden || !$('ruleModal')?.hidden || !$('settingsModal').hidden || !$('voiceModal').hidden || isCommandPaletteOpen();
    if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === 'KeyZ' && !isEditable && !modalOpen) {
      e.preventDefault(); popUndo(); return;
    }
    if (isEditable || modalOpen || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '/') { e.preventDefault(); $('fieldSearch').focus(); }
    else if (e.code === 'KeyN') { e.preventDefault(); openTaskModal(appCtx, null); }
    else if (e.code === 'KeyV') { e.preventDefault(); openAiAssistant(); }
    else if (e.code === 'KeyR') { e.preventDefault(); refreshFromServer(false); }
    else if (state.activeView === 'kovcheg' && kovCtrl.handleKeydown(e)) return;
  });
  window.addEventListener('online', () => { showToast('З’єднання відновлено', 'success'); refreshFromServer(true); });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && hasValidConfig(state.config) && navigator.onLine) {
      if (!state.lastSyncAt || (Date.now() - state.lastSyncAt > 20000) || state.pendingQueue.length > 0) refreshFromServer(true);
    }
  });
}

function init() {
  audioFx.setEnabled(state.prefs.soundEnabled !== false);
  state.sortBy = state.prefs.sortBy || 'default';
  initTactile3D(() => state.prefs.fx3d !== false);
  initTimersDock({ onNotify: showToast, onComplete: (info) => kovCtrlRef?.onTimerCompleted(info) });
  initPwaTools(appCtx);
  initModals(appCtx);
  initCommandPalette({
    state, showToast, openSettings: () => openSettingsModal(appCtx), openAiAssistant, refreshFromServer,
    createQuickTask: (status, raw) => handleInlineQuickCreate(status, raw),
    openTask: (task) => openTaskModal(appCtx, task),
    switchView: (view) => { dayCtrlRef?.flush(); state.activeView = view; render(); }
  });
  initVoice(appCtx); setBotSkin(state.prefs.botSkin || 'svg'); initBotRoam(appCtx); initAiStickies(); initStealthShell();
  const cached = loadJson(STORAGE_CACHE, null);
  if (cached && Array.isArray(cached.tasks)) {
    state.tasks = cached.tasks.map((t) => ({ ...t, status: normalizeStatus(t.status, t.done ? 'Готово' : 'Sort') }));
    state.archivedTasks = Array.isArray(cached.archivedTasks) ? cached.archivedTasks : [];
    state.lastSyncAt = cached.lastSyncAt || null;
    state.hasGeminiKey = Boolean(cached.hasGeminiKey);
    if (Array.isArray(cached.aiMemories)) state.aiMemories = cached.aiMemories;
    if (cached.telegram) state.telegram = cached.telegram; if (cached.obsidian) state.obsidian = cached.obsidian;
  }
  if (hasValidConfig(state.config) && state.tasks.length === 0) state.isInitialLoading = true;
  if (migrateLegacyHabitsToRules(state.rules, state.journal)) { saveRulesCache(); saveJournalCache(); }
  bindEvents(); render();

  if ('serviceWorker' in navigator) {
    const hadController = Boolean(navigator.serviceWorker.controller);
    let swReloading = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || swReloading) return;
      swReloading = true;
      window.location.reload();
    });
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => reg.update()).catch(() => {});
  }
  if (!hasValidConfig(state.config)) openSettingsModal(appCtx);
  else refreshFromServer(true);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
