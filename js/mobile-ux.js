import { STATUS_COLUMNS, SPHERES, SORT_LABELS, META_FILTER_LABELS, escapeHtml, safeSheetUrl } from './utils.js';
import { audioFx, haptic } from './fx.js';

const $ = (id) => document.getElementById(id);
let lastScrolledStatus = null;
const MORE_VIEWS = new Set(['calendar', 'dashboard', 'rules', 'kovcheg']);
const MORE_TAB_LABELS = { calendar: 'Календ.', dashboard: 'Стат.', rules: 'Правила', kovcheg: 'Оранж.' };
const MOBILE_VIEW_TITLES = {
  board: 'Дошка',
  planning: 'Планування',
  day: 'День',
  rules: 'Правила',
  calendar: 'Календар',
  dashboard: 'Статистика',
  kovcheg: 'Оранжерея'
};

export function isMobileViewport() {
  return window.innerWidth <= 720;
}

function getActiveFilterChips(state) {
  const chips = [];
  if (state.quickFilter === 'today') chips.push({ key: 'quick', label: 'Сьогодні' });
  else if (state.quickFilter === 'overdue') chips.push({ key: 'quick', label: 'Прострочені', isDanger: true });
  if (state.activeSphere !== 'Усі') chips.push({ key: 'sphere', label: state.activeSphere });
  if (state.activePriority !== 'Усі') chips.push({ key: 'priority', label: `Пріоритет: ${state.activePriority}` });
  if (state.activeMetaFilter && state.activeMetaFilter !== 'all') {
    chips.push({ key: 'meta', label: META_FILTER_LABELS[state.activeMetaFilter] || state.activeMetaFilter });
  }
  if (state.sortBy && state.sortBy !== 'default') {
    chips.push({ key: 'sort', label: `Сорт: ${SORT_LABELS[state.sortBy] || state.sortBy}` });
  }
  if (state.activeTag) chips.push({ key: 'tag', label: state.activeTag });
  if (state.searchQuery) chips.push({ key: 'search', label: `“${state.searchQuery}”` });
  return chips;
}

function syncFilterSheet(state, stats) {
  const searchInp = $('mobileFieldSearch');
  if (searchInp && document.activeElement !== searchInp) searchInp.value = state.searchQuery || '';
  const clearSearch = $('btnMobileClearSearch');
  if (clearSearch) clearSearch.hidden = !state.searchQuery;

  const setText = (id, val) => { const el = $(id); if (el) el.textContent = String(val); };
  setText('mStatAll', stats.activeCount);
  setText('mStatToday', stats.todayCount);
  setText('mStatOverdue', stats.overdueCount);

  for (const sp of SPHERES) {
    const badge = document.querySelector(`[data-m-sphere-count="${sp}"]`);
    if (badge) badge.textContent = String(stats.sphereCounts[sp] ?? 0);
  }

  document.querySelectorAll('#mobileQuickPills [data-quick]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.quick === state.quickFilter);
  });
  document.querySelectorAll('#mobileSpherePills [data-m-sphere]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.mSphere === state.activeSphere);
  });

  const tagRow = $('mobileTagFilterRow');
  if (tagRow) {
    tagRow.hidden = !state.activeTag;
    if (state.activeTag) setText('mobileTagFilterLabel', state.activeTag);
  }

  const mMeta = $('mobileFilterMeta');
  if (mMeta) mMeta.value = state.activeMetaFilter || 'all';
  const mSort = $('mobileSortTasks');
  if (mSort) mSort.value = state.sortBy || 'default';

  const applyBtn = $('btnMobileApplyFilters');
  if (applyBtn) applyBtn.textContent = `Готово (${stats.filteredCount})`;
}

export function syncMobileChrome(state, stats) {
  const isMob = isMobileViewport();
  const brandTitle = document.querySelector('.brand-title');
  if (brandTitle) {
    brandTitle.textContent = isMob ? (MOBILE_VIEW_TITLES[state.activeView] || 'Задачі') : 'Задачі';
  }

  document.querySelectorAll('#mobileTabBar [data-view]').forEach((btn) => {
    const active = btn.dataset.view === state.activeView;
    btn.classList.toggle('is-active', active);
    if (active) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });
  const moreActive = MORE_VIEWS.has(state.activeView);
  const moreTabBtn = $('btnMobileMoreTab');
  if (moreTabBtn) {
    moreTabBtn.classList.toggle('is-active', moreActive);
    if (moreActive) moreTabBtn.setAttribute('aria-current', 'page');
    else moreTabBtn.removeAttribute('aria-current');
  }
  const moreLabel = $('mobileMoreTabLabel');
  if (moreLabel) moreLabel.textContent = MORE_TAB_LABELS[state.activeView] || 'Ще';
  const moreDot = $('tabbarMoreDot');
  if (moreDot) moreDot.hidden = !moreActive;

  document.querySelectorAll('#mobileMoreModal [data-more-view]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.moreView === state.activeView);
  });
  document.querySelectorAll('#mobileMoreModal [data-more-sphere]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.moreSphere === state.activeSphere);
  });
  for (const sp of SPHERES) {
    const cnt = document.querySelector(`[data-more-sphere-count="${sp}"]`);
    if (cnt) cnt.textContent = String(stats.sphereCounts[sp] ?? 0);
  }

  const addFab = $('btnAdd');
  if (addFab) {
    const showFab = !isMob || state.activeView === 'board' || state.activeView === 'calendar' || state.activeView === 'planning';
    addFab.hidden = !showFab;
  }

  const tabDot = $('tabbarOverdueDot');
  if (tabDot) tabDot.hidden = stats.overdueCount === 0;

  const showFilterCtrl = state.activeView === 'board' || state.activeView === 'calendar' || state.activeView === 'dashboard';
  const filterBtn = $('btnMobileFilters');
  if (filterBtn) filterBtn.hidden = !showFilterCtrl;

  const chips = getActiveFilterChips(state);
  const filterBadge = $('mobileFilterBadge');
  if (filterBadge) {
    filterBadge.hidden = chips.length === 0;
    filterBadge.textContent = String(chips.length);
  }
  const overdueDot = $('mobileOverdueDot');
  if (overdueDot) overdueDot.hidden = !(stats.overdueCount > 0 && chips.length === 0);

  const bar = $('mobileActiveFilters');
  if (bar) {
    bar.hidden = !showFilterCtrl || chips.length === 0;
    if (!bar.hidden) {
      bar.innerHTML = chips.map((c) => `
        <button type="button" class="maf-chip${c.isDanger ? ' is-danger' : ''}" data-clear-filter="${c.key}">
          <span>${escapeHtml(c.label)}</span>
          <span aria-hidden="true">&times;</span>
        </button>`).join('') + (chips.length > 1 ? '<button type="button" class="maf-reset" data-clear-filter="all">Скинути</button>' : '');
    } else {
      bar.innerHTML = '';
    }
  }

  const sheetMobile = $('btnOpenSheetMobile');
  const sheetHref = safeSheetUrl(state.config.sheetUrl);
  if (sheetMobile) {
    sheetMobile.hidden = !sheetHref;
    if (sheetHref) sheetMobile.href = sheetHref;
  }

  const mqBar = $('mobileQuickBar');
  if (mqBar) {
    mqBar.hidden = !(isMob && state.activeView === 'board');
    if (!mqBar.hidden) {
      const activeTasks = (state.tasks || []).filter((t) => !t.done);
      const cnts = {
        all: stats.activeCount,
        today: stats.todayCount,
        overdue: stats.overdueCount,
        repeat: activeTasks.filter((t) => /\[repeat:(daily|weekly|monthly|every_n)/.test(t.notes || '')).length,
        pinned: activeTasks.filter((t) => /\[pin\]/i.test(t.notes || '')).length
      };
      mqBar.querySelectorAll('[data-mq]').forEach((btn) => {
        const k = btn.dataset.mq;
        const cntEl = btn.querySelector('[data-mq-count]');
        if (cntEl) cntEl.textContent = String(cnts[k] ?? 0);
        const on = k === 'all' ? (state.quickFilter === 'all' && state.activeMetaFilter !== 'repeat' && state.activeMetaFilter !== 'pinned')
          : (k === 'today' || k === 'overdue') ? state.quickFilter === k : state.activeMetaFilter === k;
        btn.classList.toggle('is-active', on);
      });
    }
  }

  syncFilterSheet(state, stats);

  if (isMobileViewport() && state.activeView === 'board' && lastScrolledStatus !== state.activeStatus) {
    lastScrolledStatus = state.activeStatus;
    const activeTab = document.querySelector(`#statusTabs .status-tab[data-status="${CSS.escape(state.activeStatus)}"]`);
    activeTab?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }
}

export function clearFilterKey(state, key, onSortChange) {
  if (key === 'quick' || key === 'all' || key === 'filters') state.quickFilter = 'all';
  if (key === 'sphere' || key === 'all') state.activeSphere = 'Усі';
  if (key === 'priority' || key === 'all' || key === 'filters') {
    state.activePriority = 'Усі';
    const sel = $('filterPriority');
    if (sel) sel.value = 'Усі';
  }
  if (key === 'meta' || key === 'all' || key === 'filters') {
    state.activeMetaFilter = 'all';
    const sel = $('filterMeta');
    if (sel) sel.value = 'all';
    const mSel = $('mobileFilterMeta');
    if (mSel) mSel.value = 'all';
  }
  if (key === 'sort' || key === 'all') {
    state.sortBy = 'default';
    const sel = $('sortTasks');
    if (sel) sel.value = 'default';
    const mSel = $('mobileSortTasks');
    if (mSel) mSel.value = 'default';
    if (onSortChange) onSortChange('default');
  }
  if (key === 'tag' || key === 'all' || key === 'filters') state.activeTag = '';
  if (key === 'search' || key === 'all' || key === 'filters') {
    state.searchQuery = '';
    const deskSearch = $('fieldSearch');
    if (deskSearch) deskSearch.value = '';
    const mobSearch = $('mobileFieldSearch');
    if (mobSearch) mobSearch.value = '';
  }
}

export function initMobileUx({ state, render, dayCtrl, openModal, closeModal, closeVoiceModal, onResetTask, onResetSettings, onSortChange }) {
  $('mobileTabBar')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-view]');
    if (!btn) return;
    if (state.activeView === btn.dataset.view) {
      haptic(6);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    dayCtrl.flush();
    audioFx.playClick();
    haptic(8);
    state.activeView = btn.dataset.view;
    render();
    window.scrollTo({ top: 0, behavior: 'instant' });
  });

  $('btnMobileFilters')?.addEventListener('click', () => {
    audioFx.playClick();
    openModal('filterModal');
  });

  $('btnMobileMoreTab')?.addEventListener('click', () => { audioFx.playClick(); openModal('mobileMoreModal'); });

  $('mobileMoreModal')?.addEventListener('click', (e) => {
    const viewBtn = e.target.closest('[data-more-view]');
    if (viewBtn) {
      dayCtrl.flush();
      audioFx.playClick();
      state.activeView = viewBtn.dataset.moreView;
      closeModal('mobileMoreModal');
      render();
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    const sphereBtn = e.target.closest('[data-more-sphere]');
    if (sphereBtn) {
      audioFx.playClick();
      state.activeSphere = sphereBtn.dataset.moreSphere;
      closeModal('mobileMoreModal');
      render();
      return;
    }
    const actBtn = e.target.closest('[data-more-action]');
    if (actBtn) {
      audioFx.playClick();
      closeModal('mobileMoreModal');
      const actMap = { settings: 'btnSettings', refresh: 'btnRefresh', timers: 'btnTimers', obsidian: 'btnSbObsidian' };
      $(actMap[actBtn.dataset.moreAction])?.click();
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('mobileMoreModal') && !$('mobileMoreModal').hidden) closeModal('mobileMoreModal');
  });

  $('board')?.addEventListener('click', (e) => {
    const expandBtn = e.target.closest('[data-action="plan-expand-composer"]');
    if (!expandBtn) return;
    e.stopPropagation();
    const form = expandBtn.closest('.plan-composer');
    form?.classList.add('is-expanded');
    $('planDraftInput')?.focus();
  });

  $('mobileActiveFilters')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-clear-filter]');
    if (!btn) return;
    audioFx.playClick();
    clearFilterKey(state, btn.dataset.clearFilter, onSortChange);
    render();
  });

  $('mobileQuickBar')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-mq]');
    if (!btn) return;
    const k = btn.dataset.mq;
    if (k === 'all') {
      state.quickFilter = 'all';
      if (state.activeMetaFilter === 'repeat' || state.activeMetaFilter === 'pinned') state.activeMetaFilter = 'all';
    } else if (k === 'today' || k === 'overdue') {
      state.quickFilter = state.quickFilter === k ? 'all' : k;
    } else if (k === 'repeat' || k === 'pinned') {
      state.activeMetaFilter = state.activeMetaFilter === k ? 'all' : k;
    }
    ['filterMeta', 'mobileFilterMeta'].forEach((id) => { const el = $(id); if (el) el.value = state.activeMetaFilter || 'all'; });
    audioFx.playClick(); haptic(8); render();
  });

  $('mobileFieldSearch')?.addEventListener('input', (e) => {
    state.searchQuery = e.target.value.trim();
    const deskSearch = $('fieldSearch');
    if (deskSearch) deskSearch.value = e.target.value;
    render();
  });

  $('btnMobileClearSearch')?.addEventListener('click', () => {
    clearFilterKey(state, 'search');
    render();
    $('mobileFieldSearch')?.focus();
  });

  $('mobileQuickPills')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-quick]');
    if (!btn) return;
    audioFx.playClick();
    state.quickFilter = btn.dataset.quick;
    render();
  });

  $('mobileSpherePills')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-m-sphere]');
    if (!btn) return;
    audioFx.playClick();
    state.activeSphere = btn.dataset.mSphere;
    render();
  });

  $('mobileFilterMeta')?.addEventListener('change', (e) => {
    audioFx.playClick();
    state.activeMetaFilter = e.target.value;
    render();
  });

  $('mobileSortTasks')?.addEventListener('change', (e) => {
    audioFx.playClick();
    state.sortBy = e.target.value;
    if (onSortChange) onSortChange(state.sortBy);
    render();
  });

  $('btnMobileClearTag')?.addEventListener('click', () => {
    audioFx.playClick();
    state.activeTag = '';
    render();
  });

  $('btnMobileResetFilters')?.addEventListener('click', () => {
    audioFx.playClick();
    clearFilterKey(state, 'all', onSortChange);
    render();
  });

  $('btnMobileApplyFilters')?.addEventListener('click', () => {
    audioFx.playClick();
    closeModal('filterModal');
  });

  const board = $('board');
  let touchStart = null;

  board?.addEventListener('touchstart', (e) => {
    if (!isMobileViewport() || state.activeView !== 'board' || e.touches.length !== 1) {
      touchStart = null;
      return;
    }
    if (e.target.closest('input, textarea, select, [data-no-swipe], .habit-matrix-wrap, .dash-table-wrap')) {
      touchStart = null;
      return;
    }
    const t = e.touches[0];
    touchStart = { x: t.clientX, y: t.clientY, time: Date.now() };
  }, { passive: true });

  board?.addEventListener('touchend', (e) => {
    if (!touchStart || !isMobileViewport() || state.activeView !== 'board' || e.changedTouches.length !== 1) {
      touchStart = null;
      return;
    }
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStart.x;
    const dy = t.clientY - touchStart.y;
    const dt = Date.now() - touchStart.time;
    touchStart = null;

    if (dt > 600 || Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(dy) * 1.35) return;
    const idx = STATUS_COLUMNS.indexOf(state.activeStatus);
    if (idx === -1) return;
    const nextIdx = dx < 0 ? idx + 1 : idx - 1;
    if (nextIdx < 0 || nextIdx >= STATUS_COLUMNS.length) return;
    state.activeStatus = STATUS_COLUMNS[nextIdx];
    audioFx.playClick();
    haptic(10);
    render();
    const activeCol = board.querySelector('.column.is-active');
    if (activeCol) {
      const animCls = dx < 0 ? 'is-swipe-from-right' : 'is-swipe-from-left';
      activeCol.classList.add(animCls);
      const cleanup = () => activeCol.classList.remove(animCls);
      activeCol.addEventListener('animationend', cleanup, { once: true });
      setTimeout(cleanup, 220);
    }
  }, { passive: true });

  board?.addEventListener('toggle', (e) => {
    const det = e.target.closest('.day-collapsible[data-day-section]');
    if (!det || !isMobileViewport()) return;
    state.mobileDayOpen[det.dataset.daySection] = det.open;
  }, true);

  initSheetSwipeClose({ closeModal, closeVoiceModal, onResetTask, onResetSettings });

  window.matchMedia('(max-width: 720px)').addEventListener('change', () => render());
}

function initSheetSwipeClose({ closeModal, closeVoiceModal, onResetTask, onResetSettings }) {
  const configs = [
    { id: 'taskModal', close: () => closeModal('taskModal', onResetTask) },
    { id: 'filterModal', close: () => closeModal('filterModal') },
    { id: 'mobileMoreModal', close: () => closeModal('mobileMoreModal') },
    { id: 'settingsModal', close: () => closeModal('settingsModal', onResetSettings) },
    { id: 'voiceModal', close: () => (closeVoiceModal ? closeVoiceModal() : closeModal('voiceModal')) }
  ];

  for (const cfg of configs) {
    const backdrop = $(cfg.id);
    const sheet = backdrop?.querySelector('.modal-sheet');
    if (!sheet) continue;

    let start = null;
    let dragging = false;

    const resetStyle = () => {
      sheet.style.transform = '';
      sheet.style.transition = '';
      start = null;
      dragging = false;
    };

    sheet.addEventListener('touchstart', (e) => {
      if (!isMobileViewport() || e.touches.length !== 1) return resetStyle();
      if (e.target.closest('input, textarea, select')) return resetStyle();
      const inHead = Boolean(e.target.closest('.modal-head'));
      const scroller = e.target.closest('.ai-chat-stream, .modal-body') || sheet;
      if (!inHead && scroller.scrollTop > 0) return resetStyle();
      const t = e.touches[0];
      start = { x: t.clientX, y: t.clientY, time: Date.now(), inHead, scroller };
      dragging = false;
    }, { passive: true });

    sheet.addEventListener('touchmove', (e) => {
      if (!start || e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - start.x;
      const dy = t.clientY - start.y;
      if (!dragging) {
        if (dy < 8) return;
        if (!start.inHead && start.scroller.scrollTop > 0) return resetStyle();
        if (dy <= Math.abs(dx) * 1.2) return resetStyle();
        dragging = true;
        sheet.style.transition = 'none';
      }
      if (e.cancelable) e.preventDefault();
      sheet.style.transform = `translateY(${Math.min(Math.max(0, dy), 320)}px)`;
    }, { passive: false });

    const finishSwipe = (e) => {
      if (!start) return;
      const wasDragging = dragging;
      const t = e.changedTouches?.[0];
      const dy = t ? t.clientY - start.y : 0;
      const dt = Date.now() - start.time;
      resetStyle();
      if (wasDragging && (dy > 95 || (dy > 55 && dt < 260))) {
        haptic(12);
        cfg.close();
      }
    };

    sheet.addEventListener('touchend', finishSwipe, { passive: true });
    sheet.addEventListener('touchcancel', resetStyle, { passive: true });
  }
}
