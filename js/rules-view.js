import { escapeHtml, getTodayLocal } from './utils.js';
import { makeUndoToast } from './undo-stack.js';
import {
  DEFAULT_RULE_CATEGORIES,
  getRuleHabitId,
  upsertRule,
  deleteRule,
  cycleRuleStatus,
  addRuleCategory,
  syncRulesToJournalHabits
} from './rules-store.js';
import { toggleHabitForDate } from './journal-store.js';

const $ = (id) => document.getElementById(id);

const STATUS_CLASS = {
  'Нове': 'is-new',
  'База': 'is-base',
  'Пауза': 'is-paused'
};

function renderRuleCard(item, doneTodaySet) {
  const isHabit = item.type === 'Звичка';
  const habitId = isHabit ? getRuleHabitId(item.id) : '';
  const isDoneToday = isHabit && doneTodaySet.has(habitId);
  const statusCls = STATUS_CLASS[item.status] || 'is-new';
  const isPaused = item.status === 'Пауза';
  const hasRemind = Boolean(item.remind && item.time && !isPaused);

  const checkHtml = isHabit && !isPaused
    ? `<button type="button" class="rule-check-btn${isDoneToday ? ' is-done' : ''}" data-action="rule-toggle-today" data-rule-id="${escapeHtml(item.id)}" title="${isDoneToday ? 'Виконано сьогодні (натисніть, щоб зняти)' : 'Відмітити виконання за сьогодні'}" aria-pressed="${isDoneToday ? 'true' : 'false'}">${isDoneToday ? '✓' : ''}</button>`
    : `<span class="rule-type-dot${isHabit ? ' is-habit' : ' is-principle'}" aria-hidden="true">${isHabit ? '○' : '◆'}</span>`;

  const triggerParts = [];
  if (item.time) triggerParts.push(`<span class="rule-badge is-time">${escapeHtml(item.time)}</span>`);
  if (item.trigger) triggerParts.push(`<span class="rule-badge is-trigger">${escapeHtml(item.trigger)}</span>`);
  if (hasRemind) {
    const syncedMark = item.eventId ? 'У Календарі' : 'Для Календаря';
    triggerParts.push(`<span class="rule-badge is-remind${item.eventId ? ' is-synced' : ''}" title="${syncedMark}">🔔 ${syncedMark}</span>`);
  }

  return `
    <article class="rule-card${isPaused ? ' is-paused' : ''}${isDoneToday ? ' is-done-today' : ''}" data-rule-id="${escapeHtml(item.id)}">
      <div class="rule-card-left">
        ${checkHtml}
      </div>
      <div class="rule-card-body" data-action="rule-edit" data-rule-id="${escapeHtml(item.id)}">
        <div class="rule-card-top">
          <h3 class="rule-card-title">${escapeHtml(item.title)}</h3>
          <div class="rule-card-pills">
            <span class="rule-type-pill ${isHabit ? 'is-habit' : 'is-principle'}">${escapeHtml(item.type)}</span>
            <button type="button" class="rule-status-pill ${statusCls}" data-action="rule-cycle-status" data-rule-id="${escapeHtml(item.id)}" title="Змінити статус (Нове → База → Пауза)">${escapeHtml(item.status)}</button>
          </div>
        </div>
        ${triggerParts.length ? `<div class="rule-meta-row">${triggerParts.join('')}</div>` : ''}
        ${item.note ? `<p class="rule-note">${escapeHtml(item.note)}</p>` : ''}
      </div>
      <button type="button" class="rule-edit-btn" data-action="rule-edit" data-rule-id="${escapeHtml(item.id)}" aria-label="Редагувати правило" title="Редагувати">✎</button>
    </article>`;
}

export function renderRulesView(state, nowInfo) {
  const rules = state.rules || { categories: DEFAULT_RULE_CATEGORIES, items: [] };
  const items = Array.isArray(rules.items) ? rules.items : [];
  const categories = Array.isArray(rules.categories) && rules.categories.length ? rules.categories : DEFAULT_RULE_CATEGORIES;

  const activeCat = state.rulesCategory || 'Усі';
  const activeType = state.rulesType || 'Усі';
  const activeStatus = state.rulesStatus || 'active';

  const todayStr = (nowInfo && nowInfo.date) || getTodayLocal().date;
  const todayEntry = state.journal?.entries?.[todayStr];
  const doneTodaySet = new Set(Array.isArray(todayEntry?.doneHabits) ? todayEntry.doneHabits : []);

  const totalCount = items.length;
  const habitsCount = items.filter((i) => i.type === 'Звичка' && i.status !== 'Пауза').length;
  const principlesCount = items.filter((i) => i.type === 'Принцип' && i.status !== 'Пауза').length;
  const newHabitsCount = items.filter((i) => i.type === 'Звичка' && i.status === 'Нове').length;
  const remindCount = items.filter((i) => i.remind && i.time && i.status !== 'Пауза').length;

  const filtered = items.filter((it) => {
    if (activeCat !== 'Усі' && it.category !== activeCat) return false;
    if (activeType !== 'Усі' && it.type !== activeType) return false;
    if (activeStatus === 'active' && it.status === 'Пауза') return false;
    if (activeStatus !== 'all' && activeStatus !== 'active' && it.status !== activeStatus) return false;
    return true;
  });

  const catChips = ['Усі', ...categories].map((cat) => {
    const count = cat === 'Усі' ? items.length : items.filter((i) => i.category === cat).length;
    const isAct = activeCat === cat;
    return `<button type="button" class="rules-cat-chip${isAct ? ' is-active' : ''}" data-action="rule-filter-cat" data-cat="${escapeHtml(cat)}">${escapeHtml(cat)} <span class="rules-chip-cnt">${count}</span></button>`;
  }).join('');

  const addCatHtml = state.rulesAddingCat
    ? `<form class="rules-cat-form" id="rulesCatForm"><input type="text" class="rules-cat-input" id="rulesNewCatInput" placeholder="Назва категорії..." maxlength="40" autocomplete="off"><button type="submit" class="rules-cat-save">OK</button><button type="button" class="rules-cat-cancel" data-action="rule-cancel-cat">&times;</button></form>`
    : `<button type="button" class="rules-cat-add" data-action="rule-open-add-cat">+ Категорія</button>`;

  const typeBtns = [
    { key: 'Усі', label: 'Усі' },
    { key: 'Звичка', label: 'Звички' },
    { key: 'Принцип', label: 'Принципи' }
  ].map((b) => `<button type="button" class="rules-seg-btn${activeType === b.key ? ' is-active' : ''}" data-action="rule-filter-type" data-type="${b.key}">${b.label}</button>`).join('');

  const statusBtns = [
    { key: 'active', label: 'Активні' },
    { key: 'Нове', label: 'Нове' },
    { key: 'База', label: 'База' },
    { key: 'Пауза', label: 'Пауза' },
    { key: 'all', label: 'Усі' }
  ].map((b) => `<button type="button" class="rules-seg-btn${activeStatus === b.key ? ' is-active' : ''}" data-action="rule-filter-status" data-status="${b.key}">${b.label}</button>`).join('');

  let contentHtml = '';
  if (!filtered.length) {
    contentHtml = `
      <div class="rules-empty">
        <p>У цьому фільтрі правил ще немає.</p>
        <button type="button" class="btn btn-primary" data-action="rule-open-new">+ Додати правило</button>
      </div>`;
  } else if (activeCat === 'Усі') {
    const groups = new Map();
    for (const cat of categories) groups.set(cat, []);
    for (const it of filtered) {
      if (!groups.has(it.category)) groups.set(it.category, []);
      groups.get(it.category).push(it);
    }
    const sections = [];
    for (const [cat, list] of groups.entries()) {
      if (!list.length) continue;
      sections.push(`
        <section class="rules-group">
          <div class="rules-group-head">
            <h2 class="rules-group-title">${escapeHtml(cat)}</h2>
            <span class="rules-group-count">${list.length}</span>
            <button type="button" class="rules-group-add" data-action="rule-open-new" data-cat="${escapeHtml(cat)}" title="Додати у «${escapeHtml(cat)}»">+</button>
          </div>
          <div class="rules-cards-grid">${list.map((it) => renderRuleCard(it, doneTodaySet)).join('')}</div>
        </section>`);
    }
    contentHtml = sections.join('');
  } else {
    contentHtml = `<div class="rules-cards-grid">${filtered.map((it) => renderRuleCard(it, doneTodaySet)).join('')}</div>`;
  }

  return `
    <div class="rules-view">
      <header class="rules-head">
        <div class="rules-metrics">
          <div class="rules-metric"><span>Усього</span><strong>${totalCount}</strong></div>
          <div class="rules-metric"><span>Звички</span><strong>${habitsCount}</strong></div>
          <div class="rules-metric"><span>Принципи</span><strong>${principlesCount}</strong></div>
          <div class="rules-metric${newHabitsCount > 3 ? ' is-warn' : ''}" title="Рекомендовано тестувати до 3 нових звичок одночасно">
            <span>У тесті</span><strong>${newHabitsCount}/3</strong>
          </div>
        </div>
        <div class="rules-head-actions">
          <button type="button" class="btn btn-secondary rules-cal-btn" data-action="rule-sync-calendar" title="Синхронізувати щоденні нагадування у Google Календар «Правила»">
            🔔 Календар${remindCount ? ` (${remindCount})` : ''}
          </button>
          <button type="button" class="btn btn-primary" data-action="rule-open-new">+ Правило</button>
        </div>
      </header>

      <div class="rules-cats-bar">
        ${catChips}
        ${addCatHtml}
      </div>

      <div class="rules-filters-row">
        <div class="rules-seg">${typeBtns}</div>
        <div class="rules-seg">${statusBtns}</div>
      </div>

      <div class="rules-content">
        ${contentHtml}
      </div>
    </div>`;
}

export function createRulesController(ctx) {
  const {
    state,
    render,
    saveRulesCache,
    saveJournalCache,
    enqueueAction,
    showToast,
    openModal,
    closeModal,
    ensureConfigured,
    audioFx,
    onHabitToggled,
    onRuleMastered
  } = ctx;

  let editingRuleId = null;
  let deleteConfirmTimer = null;

  function resetDeleteBtn() {
    if (deleteConfirmTimer) { clearTimeout(deleteConfirmTimer); deleteConfirmTimer = null; }
    const btn = $('btnDeleteRule');
    if (btn) {
      btn.dataset.armed = '';
      btn.textContent = 'Видалити';
    }
  }

  function persistRules(successText = '') {
    syncRulesToJournalHabits(state.rules, state.journal);
    saveRulesCache();
    saveJournalCache();
    render();
    enqueueAction({
      action: 'saveRules',
      fields: {
        categories: state.rules.categories,
        items: state.rules.items
      },
      successText
    });
  }

  function openRuleModal(rule = null, presetCategory = '') {
    editingRuleId = rule ? rule.id : null;
    resetDeleteBtn();

    const titleEl = $('ruleModalTitle');
    if (titleEl) titleEl.textContent = rule ? 'Редагувати правило' : 'Нове правило';

    const catSelect = $('fieldRuleCategory');
    if (catSelect) {
      const cats = state.rules?.categories?.length ? state.rules.categories : DEFAULT_RULE_CATEGORIES;
      catSelect.innerHTML = cats.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('') +
        `<option value="__new__">+ Нова категорія…</option>`;
      const targetCat = rule?.category || (presetCategory && presetCategory !== 'Усі' ? presetCategory : (state.rulesCategory && state.rulesCategory !== 'Усі' ? state.rulesCategory : cats[0]));
      catSelect.value = cats.includes(targetCat) ? targetCat : cats[0];
    }

    const customCatWrap = $('ruleCustomCatWrap');
    const customCatInput = $('fieldRuleCustomCat');
    if (customCatWrap) customCatWrap.hidden = true;
    if (customCatInput) customCatInput.value = '';

    $('fieldRuleTitle').value = rule?.title || '';
    $('fieldRuleType').value = rule?.type || 'Звичка';
    $('fieldRuleStatus').value = rule?.status || 'Нове';
    $('fieldRuleTime').value = rule?.time || '';
    $('fieldRuleTrigger').value = rule?.trigger || '';
    $('fieldRuleRemind').checked = Boolean(rule?.remind);
    $('fieldRuleNote').value = rule?.note || '';

    const delBtn = $('btnDeleteRule');
    if (delBtn) delBtn.hidden = !rule;

    openModal('ruleModal');
    setTimeout(() => $('fieldRuleTitle')?.focus(), 40);
  }

  function closeRuleModal() {
    editingRuleId = null;
    resetDeleteBtn();
    closeModal('ruleModal');
  }

  function bindModalEvents() {
    $('btnCloseRuleModal')?.addEventListener('click', closeRuleModal);
    $('btnCancelRule')?.addEventListener('click', closeRuleModal);
    $('ruleModal')?.addEventListener('click', (e) => {
      if (e.target === $('ruleModal')) closeRuleModal();
    });

    $('fieldRuleCategory')?.addEventListener('change', (e) => {
      const isNew = e.target.value === '__new__';
      const wrap = $('ruleCustomCatWrap');
      if (wrap) wrap.hidden = !isNew;
      if (isNew) $('fieldRuleCustomCat')?.focus();
    });

    $('fieldRuleTime')?.addEventListener('input', (e) => {
      if (e.target.value && !editingRuleId) {
        $('fieldRuleRemind').checked = true;
      }
    });

    $('ruleForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = $('fieldRuleTitle').value.trim();
      if (!title) {
        showToast('Введіть назву правила', 'error');
        $('fieldRuleTitle').focus();
        return;
      }
      let category = $('fieldRuleCategory').value;
      if (category === '__new__') {
        category = $('fieldRuleCustomCat').value.trim();
        if (!category) {
          showToast('Введіть назву нової категорії', 'error');
          $('fieldRuleCustomCat').focus();
          return;
        }
      }
      const time = $('fieldRuleTime').value.trim();
      const remind = $('fieldRuleRemind').checked && Boolean(time);
      if ($('fieldRuleRemind').checked && !time) {
        showToast('Для нагадування в Календарі вкажіть час (напр. 07:30)', 'error');
        $('fieldRuleTime').focus();
        return;
      }

      upsertRule(state.rules, {
        id: editingRuleId,
        title,
        category,
        type: $('fieldRuleType').value,
        status: $('fieldRuleStatus').value,
        time,
        trigger: $('fieldRuleTrigger').value.trim(),
        remind,
        note: $('fieldRuleNote').value.trim()
      });

      const wasEdit = Boolean(editingRuleId);
      closeRuleModal();
      audioFx?.playDone?.();
      persistRules(wasEdit ? 'Правило оновлено' : 'Правило додано');
    });

    $('btnDeleteRule')?.addEventListener('click', () => {
      if (!editingRuleId) return;
      const btn = $('btnDeleteRule');
      if (btn.dataset.armed !== '1') {
        btn.dataset.armed = '1';
        btn.textContent = 'Підтвердити видалення?';
        deleteConfirmTimer = setTimeout(resetDeleteBtn, 3200);
        return;
      }
      const idToDelete = editingRuleId;
      const prevRules = structuredClone(state.rules);
      deleteRule(state.rules, idToDelete);
      closeRuleModal();
      audioFx?.playClick?.();
      saveRulesCache();
      if (syncRulesToJournalHabits(state.rules, state.journal)) saveJournalCache();
      render();
      enqueueAction({ action: 'saveRules', fields: { rules: state.rules }, successText: '' });
      showToast('Правило видалено', '', makeUndoToast('Видалення правила', () => {
        state.rules.categories = prevRules.categories;
        state.rules.items = prevRules.items;
        saveRulesCache();
        if (syncRulesToJournalHabits(state.rules, state.journal)) saveJournalCache();
        render(); audioFx?.playClick?.();
        enqueueAction({ action: 'saveRules', fields: { rules: state.rules }, successText: '' });
        showToast('Правило відновлено', 'success');
      }));
    });
  }

  function handleAction(act, el) {
    if (act === 'rule-filter-cat') {
      state.rulesCategory = el.dataset.cat || 'Усі';
      audioFx?.playClick?.();
      render();
      return true;
    }
    if (act === 'rule-filter-type') {
      state.rulesType = el.dataset.type || 'Усі';
      audioFx?.playClick?.();
      render();
      return true;
    }
    if (act === 'rule-filter-status') {
      state.rulesStatus = el.dataset.status || 'active';
      audioFx?.playClick?.();
      render();
      return true;
    }
    if (act === 'rule-open-add-cat') {
      state.rulesAddingCat = true;
      render();
      setTimeout(() => $('rulesNewCatInput')?.focus(), 20);
      return true;
    }
    if (act === 'rule-cancel-cat') {
      state.rulesAddingCat = false;
      render();
      return true;
    }
    if (act === 'rule-open-new') {
      openRuleModal(null, el.dataset.cat || '');
      return true;
    }
    if (act === 'rule-edit') {
      const rule = state.rules.items.find((r) => r.id === el.dataset.ruleId);
      if (rule) openRuleModal(rule);
      return true;
    }
    if (act === 'rule-cycle-status') {
      const prevStatus = (state.rules.items.find((r) => r.id === el.dataset.ruleId) || {}).status;
      const updated = cycleRuleStatus(state.rules, el.dataset.ruleId);
      if (updated) {
        audioFx?.playClick?.();
        persistRules(`Статус: ${updated.status}`);
        if (prevStatus !== 'База' && updated.status === 'База' && onRuleMastered) onRuleMastered(updated);
      }
      return true;
    }
    if (act === 'rule-toggle-today') {
      const rule = state.rules.items.find((r) => r.id === el.dataset.ruleId);
      if (!rule || rule.type !== 'Звичка') return true;
      syncRulesToJournalHabits(state.rules, state.journal);
      const today = getTodayLocal().date;
      const habitId = getRuleHabitId(rule.id);
      const prevEntry = state.journal?.entries?.[today];
      const wasDone = Boolean(prevEntry && Array.isArray(prevEntry.doneHabits) && prevEntry.doneHabits.includes(habitId));
      const entry = toggleHabitForDate(state.journal, today, habitId);
      const isNowDone = Array.isArray(entry.doneHabits) && entry.doneHabits.includes(habitId);
      saveJournalCache();
      audioFx?.playDone?.();
      render();
      if (!wasDone && isNowDone && onHabitToggled) onHabitToggled(rule.title, habitId, today);
      enqueueAction({
        action: 'saveJournalDay',
        fields: {
          date: today,
          rating: entry.rating,
          focus: entry.focus,
          doneHabits: entry.doneHabits,
          wins: entry.wins,
          blockers: entry.blockers,
          note: entry.note || '',
          analysis: entry.analysis || ''
        },
        successText: ''
      });
      return true;
    }
    if (act === 'rule-sync-calendar') {
      if (!ensureConfigured()) return true;
      audioFx?.playClick?.();
      showToast('Синхронізую нагадування з Календарем «Правила»...');
      enqueueAction({
        action: 'syncRulesCalendar',
        fields: {},
        successText: 'Календар «Правила» синхронізовано'
      });
      return true;
    }
    return false;
  }

  function handleBoardSubmit(e) {
    const form = e.target.closest('#rulesCatForm');
    if (!form) return false;
    e.preventDefault();
    const val = $('rulesNewCatInput')?.value.trim();
    state.rulesAddingCat = false;
    if (val) {
      const added = addRuleCategory(state.rules, val);
      if (added) {
        state.rulesCategory = added;
        audioFx?.playDone?.();
        persistRules(`Категорію «${added}» додано`);
        return true;
      }
    }
    render();
    return true;
  }

  bindModalEvents();
  return { handleAction, handleBoardSubmit, openRuleModal, closeRuleModal };
}
