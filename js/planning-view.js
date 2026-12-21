import { escapeHtml, renderRichText, getTodayLocal } from './utils.js';
import { apiPost, hasValidConfig, enqueueOfflineOrSend } from './api.js';
import {
  PLAN_STAGES,
  normalizePlanItem,
  extractPlanContent,
  setPlanStepDone,
  mergeAiAnalysisIntoNote,
  filterPlanningItems,
  countPlanStages
} from './planning-store.js';
import { createPlanVoiceDictation, renderPlanReviewPanel, handlePlanReviewAction } from './planning-tools.js';

const PROMOTE_COLS = ['Sort', 'Short', 'Mid', 'Long', 'Фокус'];
const SPHERE_OPTIONS = ['', 'Крипта', 'Навчання', 'Життя'];

function renderStepRow(item, step) {
  const col = step.suggestedStatus || 'Sort';
  return `
    <div class="plan-step${step.done ? ' is-done' : ''}">
      <button type="button" class="plan-step-check${step.done ? ' is-checked' : ''}" data-action="plan-toggle-step" data-plan-id="${escapeHtml(item.id)}" data-line="${step.lineIndex}" aria-label="Позначити крок">${step.done ? '✓' : ''}</button>
      <span class="plan-step-text">${escapeHtml(step.text)}</span>
      ${step.done
        ? '<span class="plan-step-sent">Готово</span>'
        : `<button type="button" class="plan-step-promote" data-action="plan-promote-step" data-plan-id="${escapeHtml(item.id)}" data-line="${step.lineIndex}" data-col="${escapeHtml(col)}" title="Створити задачу у колонці ${escapeHtml(col)}">У ${escapeHtml(col)}</button>`}
    </div>`;
}

function renderEditCard(item, saving) {
  return `
    <article class="plan-card is-editing" data-plan-id="${escapeHtml(item.id)}">
      <form class="plan-edit-form" data-plan-edit-id="${escapeHtml(item.id)}">
        <input type="text" name="title" class="plan-inp" value="${escapeHtml(item.title)}" placeholder="Назва думки або теми" maxlength="120" required>
        <div class="plan-edit-meta">
          <select name="stage" class="plan-select" aria-label="Стадія">
            ${PLAN_STAGES.map((s) => `<option value="${s.id}"${item.stage === s.id ? ' selected' : ''}>${escapeHtml(s.label)}</option>`).join('')}
          </select>
          <select name="sphere" class="plan-select" aria-label="Сфера">
            ${SPHERE_OPTIONS.map((sp) => `<option value="${escapeHtml(sp)}"${item.sphere === sp ? ' selected' : ''}>${sp || 'Без сфери'}</option>`).join('')}
          </select>
          <input type="text" name="tags" class="plan-inp" value="${escapeHtml(item.tags.join(', '))}" placeholder="Теги через кому">
          <input type="text" name="links" class="plan-inp" value="${escapeHtml(item.links.join(', '))}" placeholder="Хаби Obsidian (Ідеї, Крипта)">
        </div>
        <textarea name="body" class="plan-textarea" rows="6" placeholder="Вільні думки, аргументи або кроки (- [ ] крок)...">${escapeHtml(item.body)}</textarea>
        <div class="plan-card-foot">
          <button type="button" class="btn btn-ghost" data-action="plan-edit-cancel">Скасувати</button>
          <button type="submit" class="btn btn-primary"${saving ? ' disabled' : ''}>${saving ? 'Збереження…' : 'Зберегти'}</button>
        </div>
      </form>
    </article>`;
}

function renderPlanCard(item, ui) {
  const isEditing = ui.editingId === item.id;
  const isBusy = ui.busyId === item.id;
  if (isEditing) return renderEditCard(item, isBusy);

  const { prose, steps } = extractPlanContent(item.body);
  const doneSteps = steps.filter((s) => s.done).length;
  const isConfirmDel = ui.deleteConfirmId === item.id;
  const targetCol = ui.promoteCol || 'Sort';

  const sphereDot = item.sphere
    ? `<span class="plan-sphere-pill" data-sphere="${escapeHtml(item.sphere)}">${escapeHtml(item.sphere)}</span>`
    : '';
  const tagsHtml = item.tags.map((t) => `<span class="plan-tag">#${escapeHtml(t)}</span>`).join('');
  const linksHtml = item.links.map((l) => `<span class="plan-hub">[[${escapeHtml(l)}]]</span>`).join('');

  return `
    <article class="plan-card is-stage-${escapeHtml(item.stage)}${isBusy ? ' is-busy' : ''}" data-plan-id="${escapeHtml(item.id)}">
      <div class="plan-card-head">
        <div class="plan-card-badges">
          <select class="plan-stage-select is-${escapeHtml(item.stage)}" data-action="plan-change-stage" data-plan-id="${escapeHtml(item.id)}" aria-label="Статус думки">
            ${PLAN_STAGES.map((s) => `<option value="${s.id}"${item.stage === s.id ? ' selected' : ''}>${escapeHtml(s.label)}</option>`).join('')}
          </select>
          ${sphereDot}
          ${item.localOnly ? '<span class="plan-local-badge" title="Збережено локально">Локально</span>' : ''}
        </div>
        <span class="plan-date">${escapeHtml(item.date || '')}</span>
      </div>

      <h3 class="plan-card-title">${escapeHtml(item.title)}</h3>

      ${prose ? `<div class="plan-card-prose">${renderRichText(prose)}</div>` : ''}

      ${steps.length ? `
        <div class="plan-steps-wrap">
          <div class="plan-steps-head">
            <span>Кроки</span>
            <span class="plan-steps-count">${doneSteps}/${steps.length}</span>
          </div>
          <div class="plan-steps-list">${steps.map((st) => renderStepRow(item, st)).join('')}</div>
        </div>` : ''}

      ${(tagsHtml || linksHtml) ? `<div class="plan-meta-row">${tagsHtml}${linksHtml}</div>` : ''}

      <div class="plan-card-foot">
        <div class="plan-foot-left">
          <button type="button" class="plan-btn is-ai" data-action="plan-ai-analyze" data-plan-id="${escapeHtml(item.id)}"${isBusy ? ' disabled' : ''}>${isBusy ? 'ШІ розбирає…' : 'Розібрати ШІ'}</button>
          <button type="button" class="plan-btn is-promote" data-action="plan-promote-card" data-plan-id="${escapeHtml(item.id)}" data-col="${escapeHtml(targetCol)}"${isBusy ? ' disabled' : ''} title="Перенести картку на Дошку у колонку ${escapeHtml(targetCol)}">В задачі (${escapeHtml(targetCol)})</button>
          <button type="button" class="plan-btn is-ark" data-action="plan-to-kovcheg" data-plan-id="${escapeHtml(item.id)}"${isBusy ? ' disabled' : ''} title="Прокласти Острів-Ціль у ШІ-Штурмані Ковчега">⛵ На курс</button>
        </div>
        <div class="plan-foot-right">
          <button type="button" class="plan-btn-icon" data-action="plan-edit-open" data-plan-id="${escapeHtml(item.id)}" title="Редагувати">✎</button>
          <button type="button" class="plan-btn-icon is-danger${isConfirmDel ? ' is-confirming' : ''}" data-action="plan-delete" data-plan-id="${escapeHtml(item.id)}" title="Видалити">${isConfirmDel ? 'Точно?' : '×'}</button>
        </div>
      </div>
    </article>`;
}

export function renderPlanningView(state) {
  const plan = state.planning || { items: [], folder: 'Inbox', lastLoadedAt: 0 };
  const ui = state.planningUi || { stage: 'active', sphere: 'Усі', query: '', draftText: '', draftSphere: '', promoteCol: 'Sort', loading: false, busyId: '', editingId: '', deleteConfirmId: '' };
  const counts = countPlanStages(plan.items);
  const filtered = filterPlanningItems(plan.items, ui);
  const obsConnected = Boolean(state.obsidian?.hasToken || state.obsidian?.enabled);

  const stageTabs = [
    { id: 'active', label: 'Активні', count: counts.active },
    { id: 'idea', label: 'Ідеї', count: counts.idea },
    { id: 'thinking', label: 'Продумую', count: counts.thinking },
    { id: 'ready', label: 'В задачі', count: counts.ready },
    { id: 'archived', label: 'Розібрано', count: counts.archived }
  ];

  const listHtml = filtered.length
    ? `<div class="plan-grid">${filtered.map((it) => renderPlanCard(it, ui)).join('')}</div>`
    : `<div class="plan-empty">
        <div class="plan-empty-title">${ui.loading ? 'Завантаження нотаток із Obsidian…' : (plan.items.length ? 'За цим фільтром нічого не знайдено' : 'Тут поки порожньо')}</div>
        <p class="plan-empty-sub">${plan.items.length ? 'Спробуйте іншу стадію або очистіть пошук.' : 'Запишіть будь-яку сиру думку вище — ШІ допоможе розкласти її на кроки, а потрібні пункти ви перенесете на Дошку.'}</p>
      </div>`;

  return `
    <section class="planning-view" aria-label="Планування і думки">
      <div class="plan-top-bar">
        <div class="plan-top-left">
          <h2 class="plan-heading">Планування і думки</h2>
          <span class="plan-folder-badge" title="Синхронізація з Obsidian">${obsConnected ? `Obsidian · ${escapeHtml(plan.folder || 'Inbox')}/` : 'Локальний режим'}</span>
        </div>
        <div class="plan-top-right">
          <label class="plan-col-pick" title="Колонка за замовчуванням для переносу на Дошку">
            <span>У колонку:</span>
            <select class="plan-select" data-action="plan-promote-col">
              ${PROMOTE_COLS.map((c) => `<option value="${c}"${(ui.promoteCol || 'Sort') === c ? ' selected' : ''}>${c}</option>`).join('')}
            </select>
          </label>
          <button type="button" class="pill-btn plan-review-btn" data-action="plan-review-run"${ui.reviewing || counts.active < 2 ? ' disabled' : ''} title="Тижневе ШІ-зведення всіх активних думок">${ui.reviewing ? 'ШІ зводить…' : 'Звести думки'}</button>
          <button type="button" class="pill-btn" data-action="plan-refresh"${ui.loading ? ' disabled' : ''}>${ui.loading ? 'Оновлення…' : 'Оновити'}</button>
        </div>
      </div>

      <form class="plan-composer${ui.draftText || ui.recording || ui.transcribing ? ' is-expanded' : ''}" id="planComposerForm">
        <div class="plan-composer-collapsed">
          <button type="button" class="plan-collapsed-trigger" data-action="plan-expand-composer">✎ Записати швидку думку…</button>
          <button type="button" class="plan-mic-btn${ui.recording ? ' is-recording' : ''}" data-action="plan-voice-toggle"${ui.transcribing ? ' disabled' : ''}>${ui.transcribing ? '…' : (ui.recording ? '■ Стоп' : '🎙 Голос')}</button>
        </div>
        <textarea id="planDraftInput" class="plan-composer-input" rows="3" placeholder="Запиши або надиктуй будь-яку думку, ідею чи тему на подумати… (Ctrl+Enter — зберегти)">${escapeHtml(ui.draftText || '')}</textarea>
        <div class="plan-composer-bar">
          <div class="plan-sphere-group" role="group" aria-label="Сфера думки">
            ${SPHERE_OPTIONS.map((sp) => `
              <button type="button" class="plan-sphere-btn${(ui.draftSphere || '') === sp ? ' is-active' : ''}" data-action="plan-draft-sphere" data-sphere="${escapeHtml(sp)}">${sp || 'Будь-яка'}</button>`).join('')}
          </div>
          <div class="plan-composer-actions">
            <button type="button" class="plan-mic-btn${ui.recording ? ' is-recording' : ''}" data-action="plan-voice-toggle"${ui.transcribing ? ' disabled' : ''} title="${ui.recording ? 'Зупинити запис' : 'Надиктувати думку голосом'}">${ui.transcribing ? 'Розшифровка…' : (ui.recording ? '■ Стоп' : '🎙 Голос')}</button>
            <button type="submit" class="btn btn-secondary" data-submit-mode="save"${ui.composing ? ' disabled' : ''}>Записати</button>
            <button type="button" class="btn btn-primary" data-action="plan-compose-ai"${ui.composing ? ' disabled' : ''}>${ui.composing ? 'ШІ розбирає…' : 'Записати і розібрати ШІ'}</button>
          </div>
        </div>
      </form>

      ${renderPlanReviewPanel(ui.review)}

      <div class="plan-filters-bar">
        <div class="plan-stage-tabs" role="tablist">
          ${stageTabs.map((t) => `
            <button type="button" class="plan-stage-tab${(ui.stage || 'active') === t.id ? ' is-active' : ''}" data-action="plan-filter-stage" data-stage="${t.id}">
              <span>${escapeHtml(t.label)}</span>
              <span class="tab-badge">${t.count}</span>
            </button>`).join('')}
        </div>
        <div class="plan-filter-right">
          <select class="plan-select" data-action="plan-filter-sphere" aria-label="Фільтр сфери">
            <option value="Усі"${(ui.sphere || 'Усі') === 'Усі' ? ' selected' : ''}>Усі сфери</option>
            <option value="Крипта"${ui.sphere === 'Крипта' ? ' selected' : ''}>Крипта</option>
            <option value="Навчання"${ui.sphere === 'Навчання' ? ' selected' : ''}>Навчання</option>
            <option value="Життя"${ui.sphere === 'Життя' ? ' selected' : ''}>Життя</option>
          </select>
          <input type="search" class="plan-search-inp" data-action="plan-search" value="${escapeHtml(ui.query || '')}" placeholder="Пошук думок або #тег…" autocomplete="off">
        </div>
      </div>

      ${listHtml}
    </section>`;
}

export function createPlanningController(ctx) {
  const { state, render, saveCache, savePlanningCache, syncCallbacks, showToast, ensureConfigured, audioFx, nextTempRow, onPlanProcessed, onSendToKovcheg } = ctx;
  const voiceDictation = createPlanVoiceDictation(ctx);
  let deleteTimer = null;

  const ui = () => state.planningUi;
  const findItem = (id) => (state.planning?.items || []).find((it) => it.id === id);

  function upsertItem(nextItem, replaceId = null) {
    const clean = normalizePlanItem(nextItem);
    const list = state.planning.items || [];
    const idx = list.findIndex((it) => it.id === (replaceId || clean.id));
    if (idx !== -1) list[idx] = clean;
    else list.unshift(clean);
    state.planning.items = list;
    savePlanningCache();
  }

  async function loadFromServer(force = false) {
    if (!hasValidConfig(state.config) || !navigator.onLine) return;
    if (ui().loading) return;
    const stale = !state.planning.lastLoadedAt || (Date.now() - state.planning.lastLoadedAt > 60000);
    if (!force && !stale && state.planning.items.length > 0) return;

    ui().loading = true;
    render();
    try {
      const res = await apiPost(state.config, { action: 'listPlanning' });
      const remoteItems = Array.isArray(res.items) ? res.items.map(normalizePlanItem) : [];
      const localOnly = (state.planning.items || []).filter((it) => it.localOnly);
      state.planning.items = [...localOnly, ...remoteItems];
      if (res.folder) state.planning.folder = res.folder;
      state.planning.lastLoadedAt = Date.now();
      savePlanningCache();
      if (force) showToast(`Планування оновлено (${remoteItems.length})`, 'success');
    } catch (err) {
      if (force) showToast(err?.message || 'Не вдалося завантажити Планування', 'error');
    } finally {
      ui().loading = false;
      render();
    }
  }

  async function persistItem(item, replaceId = null) {
    if (!hasValidConfig(state.config) || !navigator.onLine) {
      const local = normalizePlanItem({ ...item, localOnly: true });
      upsertItem(local, replaceId);
      return local;
    }
    const res = await apiPost(state.config, { action: 'savePlanningNote', note: item });
    const saved = normalizePlanItem(res.item || item);
    upsertItem(saved, replaceId || item.id);
    return saved;
  }

  async function saveDraft(withAi = false) {
    const inp = document.getElementById('planDraftInput');
    const rawText = (inp ? inp.value : ui().draftText || '').trim();
    if (!rawText) {
      inp?.focus();
      return showToast('Напишіть хоча б одну думку', 'error');
    }

    const firstLine = rawText.split('\n')[0].replace(/^[-*#\s]+/, '').trim();
    const today = getTodayLocal().date;
    let draft = normalizePlanItem({
      title: firstLine.slice(0, 68) || 'Нова думка',
      body: rawText,
      stage: 'idea',
      sphere: ui().draftSphere || '',
      date: today,
      created: `${today} ${new Date().toTimeString().slice(0, 5)}`,
      source: 'tasks-pwa-plan'
    });

    ui().composing = true;
    ui().draftText = rawText;
    render();
    try {
      if (withAi) {
        if (!ensureConfigured()) return;
        const aiRes = await apiPost(state.config, { action: 'aiAnalyzePlanning', title: draft.title, text: rawText });
        draft = mergeAiAnalysisIntoNote(draft, aiRes.analysis);
      }
      await persistItem(draft);
      ui().draftText = '';
      audioFx.playSuccess();
      showToast(withAi ? 'Думку записано і розібрано ШІ' : 'Думку збережено в Планування', 'success');
    } catch (err) {
      showToast(err?.message || 'Не вдалося зберегти думку', 'error');
    } finally {
      ui().composing = false;
      render();
    }
  }

  async function analyzeExisting(id) {
    const item = findItem(id);
    if (!item || !ensureConfigured()) return;
    ui().busyId = id;
    render();
    try {
      const res = await apiPost(state.config, { action: 'aiAnalyzePlanning', title: item.title, text: item.body || item.title });
      const merged = mergeAiAnalysisIntoNote(item, res.analysis);
      await persistItem(merged, item.id);
      audioFx.playSuccess();
      showToast(`ШІ розібрав: додано ${res.analysis?.steps?.length || 0} кроків`, 'success');
    } catch (err) {
      showToast(err?.message || 'Помилка ШІ-розбору', 'error');
    } finally {
      ui().busyId = '';
      render();
    }
  }

  async function promoteStepToBoard(id, lineIndex, col) {
    if (!ensureConfigured()) return;
    const item = findItem(id);
    if (!item) return;
    const { steps } = extractPlanContent(item.body);
    const step = steps.find((s) => s.lineIndex === lineIndex);
    if (!step) return;

    const status = PROMOTE_COLS.includes(col) ? col : (ui().promoteCol || 'Sort');
    const sphere = item.sphere || 'Життя';
    const tagsStr = item.tags.map((t) => `#${t}`).join(' ');
    const notes = [`Із планування: ${item.title}`, tagsStr].filter(Boolean).join('\n').trim();

    state.tasks.push({ row: nextTempRow(), done: false, sphere, task: step.text, status, priority: step.suggestedPriority || 'Середній', deadline: '', time: '', notes, inCalendar: false });
    saveCache();
    enqueueOfflineOrSend(state, {
      action: 'create',
      fields: { sphere, task: step.text, status, priority: step.suggestedPriority || 'Середній', deadline: '', time: '', notes, addToCalendar: false },
      successText: `Крок додано у ${status}`
    }, syncCallbacks);

    const updated = normalizePlanItem({ ...item, body: setPlanStepDone(item.body, lineIndex, true) });
    upsertItem(updated, item.id);
    if (onPlanProcessed) onPlanProcessed(item);
    audioFx.playSuccess();
    render();
    persistItem(updated, item.id).catch(() => {});
  }

  async function promoteCardToBoard(id, col) {
    if (!ensureConfigured()) return;
    const item = findItem(id);
    if (!item) return;
    const status = PROMOTE_COLS.includes(col) ? col : (ui().promoteCol || 'Sort');
    const sphere = item.sphere || 'Життя';
    const tagsStr = item.tags.map((t) => `#${t}`).join(' ');
    const notes = [item.body, tagsStr].filter(Boolean).join('\n\n').trim();

    state.tasks.push({ row: nextTempRow(), done: false, sphere, task: item.title, status, priority: 'Середній', deadline: '', time: '', notes, inCalendar: false });
    saveCache();
    enqueueOfflineOrSend(state, {
      action: 'create',
      fields: { sphere, task: item.title, status, priority: 'Середній', deadline: '', time: '', notes, addToCalendar: false },
      successText: `Перенесено на Дошку (${status})`
    }, syncCallbacks);

    const updated = normalizePlanItem({ ...item, stage: 'archived' });
    upsertItem(updated, item.id);
    if (onPlanProcessed) onPlanProcessed(item);
    audioFx.playSuccess();
    render();
    persistItem(updated, item.id).catch(() => {});
  }

  async function deleteItem(id) {
    const item = findItem(id);
    if (!item) return;
    if (ui().deleteConfirmId !== id) {
      ui().deleteConfirmId = id;
      if (deleteTimer) clearTimeout(deleteTimer);
      deleteTimer = setTimeout(() => { ui().deleteConfirmId = ''; render(); }, 3200);
      render();
      return;
    }
    ui().deleteConfirmId = '';
    state.planning.items = state.planning.items.filter((it) => it.id !== id);
    savePlanningCache();
    audioFx.playClick();
    render();
    if (!item.localOnly && item.path && hasValidConfig(state.config) && navigator.onLine) {
      try {
        await apiPost(state.config, { action: 'deletePlanningNote', path: item.path, sha: item.sha });
        showToast('Нотатку видалено з Obsidian', 'success');
      } catch (err) {
        showToast(err?.message || 'Не вдалося видалити файл у GitHub', 'error');
      }
    }
  }

  function handleBoardSubmit(e) {
    if (e.target.id === 'planComposerForm') {
      e.preventDefault();
      saveDraft(false);
      return true;
    }
    const editForm = e.target.closest('.plan-edit-form');
    if (editForm) {
      e.preventDefault();
      const id = editForm.dataset.planEditId;
      const item = findItem(id);
      if (!item) return true;
      const fd = new FormData(editForm);
      const next = normalizePlanItem({
        ...item,
        title: String(fd.get('title') || '').trim() || item.title,
        stage: String(fd.get('stage') || item.stage),
        sphere: String(fd.get('sphere') || ''),
        tags: String(fd.get('tags') || '').split(/[\s,;]+/).filter(Boolean),
        links: String(fd.get('links') || '').split(/[\r\n,]+/).filter(Boolean),
        body: String(fd.get('body') || '').trim()
      });
      ui().busyId = id;
      render();
      persistItem(next, id)
        .then(() => { ui().editingId = ''; audioFx.playSuccess(); showToast('Збережено', 'success'); })
        .catch((err) => showToast(err?.message || 'Помилка збереження', 'error'))
        .finally(() => { ui().busyId = ''; render(); });
      return true;
    }
    return false;
  }

  function handleAction(act, actEl) {
    if (!act || !act.startsWith('plan-')) return false;
    if (handlePlanReviewAction(act, actEl, ctx, persistItem)) return true;
    const id = actEl.dataset.planId || '';
    if (act === 'plan-voice-toggle') voiceDictation.toggle();
    else if (act === 'plan-refresh') loadFromServer(true);
    else if (act === 'plan-draft-sphere') { ui().draftSphere = actEl.dataset.sphere || ''; audioFx.playClick(); render(); }
    else if (act === 'plan-compose-ai') saveDraft(true);
    else if (act === 'plan-filter-stage') { ui().stage = actEl.dataset.stage || 'active'; audioFx.playClick(); render(); }
    else if (act === 'plan-ai-analyze') analyzeExisting(id);
    else if (act === 'plan-promote-step') promoteStepToBoard(id, Number(actEl.dataset.line), actEl.dataset.col);
    else if (act === 'plan-promote-card') promoteCardToBoard(id, actEl.dataset.col);
    else if (act === 'plan-to-kovcheg') { const it = findItem(id); if (it && onSendToKovcheg) onSendToKovcheg(it.title); }
    else if (act === 'plan-toggle-step') {
      const item = findItem(id);
      if (item) {
        const next = normalizePlanItem({ ...item, body: setPlanStepDone(item.body, Number(actEl.dataset.line)) });
        upsertItem(next, id);
        audioFx.playClick();
        render();
        persistItem(next, id).catch(() => {});
      }
    }
    else if (act === 'plan-edit-open') { ui().editingId = id; render(); }
    else if (act === 'plan-edit-cancel') { ui().editingId = ''; render(); }
    else if (act === 'plan-delete') deleteItem(id);
    return true;
  }

  function handleChange(e) {
    const el = e.target.closest('[data-action^="plan-"]');
    if (!el) return false;
    const act = el.dataset.action;
    if (act === 'plan-filter-sphere') { ui().sphere = el.value; render(); return true; }
    if (act === 'plan-promote-col') { ui().promoteCol = el.value; render(); return true; }
    if (act === 'plan-change-stage') {
      const id = el.dataset.planId;
      const item = findItem(id);
      if (item && item.stage !== el.value) {
        const next = normalizePlanItem({ ...item, stage: el.value });
        upsertItem(next, id);
        audioFx.playClick();
        render();
        persistItem(next, id).catch((err) => showToast(err?.message || 'Помилка оновлення стадії', 'error'));
      }
      return true;
    }
    return false;
  }

  function handleInput(e) {
    if (e.target.id === 'planDraftInput') { ui().draftText = e.target.value; return true; }
    if (e.target.dataset?.action === 'plan-search') {
      const pos = e.target.selectionStart;
      ui().query = e.target.value;
      render();
      const nextInp = document.querySelector('.plan-search-inp');
      if (nextInp) { nextInp.focus(); if (pos != null) nextInp.setSelectionRange(pos, pos); }
      return true;
    }
    return false;
  }

  function handleKeydown(e) {
    if (e.target.id === 'planDraftInput' && (e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      saveDraft(false);
      return true;
    }
    return false;
  }

  return { loadFromServer, handleBoardSubmit, handleAction, handleChange, handleInput, handleKeydown };
}
