import {
  STORAGE_PREFS,
  escapeHtml,
  saveJson,
  getOffsetDateStr,
  normalizeStatus,
  reconcileClientDoneStatus
} from './utils.js';
import { WEEKDAYS, parseTaskMeta, serializeTaskMeta, extractTags } from './notes-meta.js';
import { audioFx } from './fx.js';
import { startFocusTimer } from './timers-dock.js';
import { enqueueOfflineOrSend } from './api.js';
import { showToast, openModal, closeModal } from './ui.js';
import { makeUndoToast, removeUndoById } from './undo-stack.js';
import { syncModalOrderBtns } from './reorder.js';
import { setBotSkin } from './voice-bot.js';
import { renderModalIslandChips } from './kovcheg-bridge.js';
import { applyBotSettings } from './bot-roam.js';
import { resetLogoutConfirm, openSettingsModal, initSettingsModal } from './settings-modal.js';

export { resetLogoutConfirm, openSettingsModal };

const $ = (id) => document.getElementById(id);
let isSubmittingTask = false;

export function resetDeleteConfirm(state) {
  if (state.deleteConfirmTimer) clearTimeout(state.deleteConfirmTimer);
  state.deleteConfirmTimer = null;
  const delBtn = $('btnDeleteTask');
  if (delBtn) {
    delBtn.classList.remove('is-confirming');
    delBtn.textContent = 'Видалити';
  }
}

function renderModalChecklist(state) {
  const wrap = $('checklistItems');
  if (!wrap) return;
  wrap.innerHTML = state.modalChecklist.map((item, idx) => `
    <div class="cl-edit-row">
      <input type="checkbox" data-cl-toggle="${idx}" ${item.done ? 'checked' : ''}>
      <span class="cl-edit-text${item.done ? ' is-done' : ''}" data-cl-edit="${idx}" title="Натисніть, щоб редагувати">${escapeHtml(item.text)}</span>
      <button type="button" class="cl-remove-btn" data-cl-del="${idx}" aria-label="Видалити крок">&times;</button>
    </div>`).join('');
}

function startChecklistItemEdit(span, state) {
  const item = state.modalChecklist[Number(span.dataset.clEdit)];
  if (!item) return;
  const input = Object.assign(document.createElement('input'), { type: 'text', className: 'cl-edit-input', value: item.text });
  span.replaceWith(input);
  input.focus();
  input.setSelectionRange(input.value.length, input.value.length);

  let finished = false;
  const finish = (save) => {
    if (finished) return;
    finished = true;
    if (save && input.value.trim()) item.text = input.value.trim();
    renderModalChecklist(state);
  };
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    finish(e.key === 'Enter');
  });
  input.addEventListener('blur', () => finish(true));
}

function syncRepeatModalFields() {
  const type = $('fieldRepeatType').value;
  $('repeatWeekdaysWrap').hidden = type !== 'weekly';
  $('repeatValWrap').hidden = !(type === 'monthly' || type === 'every_n');
  $('fieldRepeatValLabel').textContent = type === 'monthly' ? 'Число місяця' : 'Інтервал (днів)';
}

function syncModalPills() {
  const sp = $('fieldSphere')?.value;
  document.querySelectorAll('#spherePills [data-val]').forEach((b) => b.classList.toggle('is-active', b.dataset.val === sp));
}

function updateExtraSummaryBadge(state) {
  const badge = $('taskExtraBadge');
  if (!badge) return;
  const parts = [];
  if ($('fieldRepeatType')?.value !== 'none') parts.push('↻');
  const tagCount = ($('fieldTags')?.value.trim().split(/[\s,]+/).filter(Boolean) || []).length;
  if (tagCount > 0) parts.push(`${tagCount} тег.`);
  if (state.modalChecklist.length > 0) {
    const done = state.modalChecklist.filter((c) => c.done).length;
    parts.push(`✓ ${done}/${state.modalChecklist.length}`);
  }
  if ($('fieldPinned')?.checked) parts.push('📌');
  if ($('fieldAddToCalendar')?.checked) parts.push('📅');
  badge.textContent = parts.join(' · ');
}

export function openTaskModal(ctx, task = null, opts = {}) {
  const { state } = ctx;
  const isEdit = Boolean(task);
  isSubmittingTask = false;
  if ($('btnSaveTask')) $('btnSaveTask').disabled = false;
  state.editingRow = isEdit ? task.row : null;
  resetDeleteConfirm(state);

  const meta = isEdit
    ? parseTaskMeta(task.notes)
    : { cleanNotes: '', checklist: [], tags: state.activeTag ? [state.activeTag] : [], pinned: false, repeat: { type: 'none', value: '' } };

  state.modalChecklist = meta.checklist.map((c) => ({ ...c }));
  renderModalChecklist(state);
  $('fieldNewCheck').value = '';

  $('taskModalTitle').textContent = isEdit ? 'Редагувати задачу' : 'Нова задача';
  $('fieldRow').value = isEdit ? String(task.row) : '';
  $('fieldTask').value = isEdit ? task.task : '';
  $('fieldSphere').value = isEdit ? (task.sphere || 'Життя') : (state.activeSphere !== 'Усі' ? state.activeSphere : 'Життя');
  $('fieldStatus').value = isEdit ? normalizeStatus(task.status, 'Фокус') : (opts.defaultStatus || (state.activeStatus === 'Готово' ? 'Фокус' : state.activeStatus));
  $('fieldPriority').value = isEdit ? (task.priority || 'Середній') : (state.activePriority !== 'Усі' ? state.activePriority : 'Середній');
  $('fieldDeadline').value = isEdit ? (task.deadline || '') : (opts.defaultDate || '');
  $('fieldTime').value = isEdit ? (task.time || '') : '';
  $('fieldTags').value = meta.tags.join(' ');
  renderModalIslandChips($('modalIslandChips'), state, meta.tags);
  $('fieldNotes').value = meta.cleanNotes;
  $('fieldPinned').checked = Boolean(meta.pinned);
  $('fieldDone').checked = isEdit ? Boolean(task.done) : false;
  $('doneToggleWrap').hidden = !isEdit;

  $('fieldRepeatType').value = meta.repeat.type || 'none';
  $('fieldRepeatVal').value = meta.repeat.type === 'weekly' ? '' : (meta.repeat.value || '1');
  const selDays = meta.repeat.type === 'weekly' ? String(meta.repeat.value || '').split(',') : [];
  document.querySelectorAll('#repeatWeekdaysWrap input[type="checkbox"]').forEach((cb) => {
    cb.checked = selDays.includes(cb.value);
  });
  syncRepeatModalFields();

  const calCheck = $('fieldAddToCalendar');
  calCheck.checked = isEdit ? Boolean(task.inCalendar) : false;
  calCheck.disabled = isEdit ? Boolean(task.inCalendar) : false;
  $('calendarToggleText').textContent = isEdit ? (task.inCalendar ? 'Вже в Календарі' : 'Додати в Календар') : 'Одразу в Календар';
  $('btnDeleteTask').hidden = !isEdit;
  $('btnStartTaskTimer').hidden = !isEdit;
  syncModalOrderBtns(state, isEdit ? task : null);

  syncModalPills();
  const extraDetails = $('taskExtraDetails');
  if (extraDetails) extraDetails.open = window.innerWidth > 720;
  updateExtraSummaryBadge(state);

  openModal('taskModal');
  if (window.innerWidth > 720 || !isEdit || opts.focusDeadline) {
    setTimeout(() => $(opts.focusDeadline ? 'fieldDeadline' : 'fieldTask').focus(), 40);
  }
}

export function deleteTaskWithUndo(ctx, row) {
  const { state, saveCache, render, syncCallbacks, pendingDeleteTimers } = ctx;
  const target = state.tasks.find((t) => t.row === Number(row));
  if (!target) return false;

  const removedCopy = structuredClone(target);
  const deleteKey = `${removedCopy.row}_${Date.now()}`;
  state.tasks = state.tasks.filter((t) => t.row !== removedCopy.row);
  saveCache();
  render();
  audioFx.playAlert();

  let undoId = null;
  const timerId = setTimeout(() => {
    pendingDeleteTimers.delete(deleteKey);
    if (undoId) removeUndoById(undoId);
    enqueueOfflineOrSend(state, {
      action: 'delete', targetRow: removedCopy.row, expectedTask: removedCopy.task, fields: {}, successText: 'Задачу видалено'
    }, syncCallbacks);
  }, 5500);
  pendingDeleteTimers.set(deleteKey, timerId);

  const toastOpts = makeUndoToast(`Видалення: ${removedCopy.task}`, () => {
    const pending = pendingDeleteTimers.get(deleteKey);
    if (!pending) return;
    clearTimeout(pending);
    pendingDeleteTimers.delete(deleteKey);
    state.tasks.push(removedCopy);
    saveCache();
    render();
    audioFx.playClick();
    showToast('Видалення скасовано', 'success');
  }, 5500);
  undoId = toastOpts?.id || null;
  showToast(`Видалено: ${removedCopy.task}`, '', toastOpts);
  return true;
}

export function initModals(ctx) {
  const { state, saveCache, render, ensureConfigured, syncCallbacks, nextTempRow } = ctx;
  const findByRow = (r) => state.tasks.find((t) => t.row === Number(r));

  $('repeatWeekdaysWrap').innerHTML = WEEKDAYS.map(
    (w, idx) => `<label class="wd-chip"><input type="checkbox" value="${idx + 1}"><span>${w}</span></label>`
  ).join('');

  $('quickDates').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-quick-date]');
    if (!btn) return;
    const mode = btn.dataset.quickDate;
    $('fieldDeadline').value = mode === 'clear' ? '' : getOffsetDateStr(Number(mode));
    if (mode === 'clear') $('fieldTime').value = '';
  });

  const addModalCheck = () => {
    const txt = $('fieldNewCheck').value.trim();
    if (!txt) return;
    state.modalChecklist.push({ done: false, text: txt });
    $('fieldNewCheck').value = '';
    renderModalChecklist(state);
    updateExtraSummaryBadge(state);
    $('fieldNewCheck').focus();
  };
  $('btnAddCheckItem').addEventListener('click', addModalCheck);
  $('fieldNewCheck').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addModalCheck(); } });
  $('checklistItems').addEventListener('click', (e) => {
    const del = e.target.closest('[data-cl-del]');
    if (del) { state.modalChecklist.splice(Number(del.dataset.clDel), 1); renderModalChecklist(state); updateExtraSummaryBadge(state); return; }
    const editSpan = e.target.closest('[data-cl-edit]');
    if (editSpan) startChecklistItemEdit(editSpan, state);
  });
  $('checklistItems').addEventListener('change', (e) => {
    const cb = e.target.closest('[data-cl-toggle]');
    if (cb && state.modalChecklist[Number(cb.dataset.clToggle)]) {
      state.modalChecklist[Number(cb.dataset.clToggle)].done = cb.checked;
      renderModalChecklist(state);
      updateExtraSummaryBadge(state);
    }
  });

  $('spherePills')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-val]');
    if (!btn) return;
    $('fieldSphere').value = btn.dataset.val;
    audioFx.playClick();
    syncModalPills();
  });
  $('fieldSphere').addEventListener('change', syncModalPills);
  $('fieldTags').addEventListener('input', () => updateExtraSummaryBadge(state));
  $('modalIslandChips')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-island-tag]');
    if (!btn) return;
    const tag = btn.dataset.islandTag;
    const parts = $('fieldTags').value.trim().split(/[\s,]+/).filter(Boolean);
    const idx = parts.findIndex((p) => p.toLowerCase() === tag.toLowerCase());
    if (idx === -1) parts.push(tag); else parts.splice(idx, 1);
    $('fieldTags').value = parts.join(' ');
    btn.classList.toggle('is-active', idx === -1);
    updateExtraSummaryBadge(state);
  });
  $('fieldPinned').addEventListener('change', () => updateExtraSummaryBadge(state));
  $('fieldAddToCalendar').addEventListener('change', () => updateExtraSummaryBadge(state));
  $('fieldRepeatType').addEventListener('change', () => { syncRepeatModalFields(); updateExtraSummaryBadge(state); });
  $('btnStartTaskTimer').addEventListener('click', () => {
    const title = $('fieldTask').value.trim() || 'Задача';
    closeModal('taskModal', () => resetDeleteConfirm(state));
    startFocusTimer(25, title);
    showToast(`Запущено 25 хв фокус-таймер: ${title}`, 'success');
  });

  $('fieldDone').addEventListener('change', (e) => {
    const st = $('fieldStatus');
    if (e.target.checked) st.value = 'Готово';
    else if (st.value === 'Готово') st.value = 'Фокус';
  });
  $('fieldStatus').addEventListener('change', (e) => { $('fieldDone').checked = e.target.value === 'Готово'; });
  $('fieldSoundEnabled').addEventListener('change', (e) => {
    state.prefs.soundEnabled = e.target.checked;
    audioFx.setEnabled(e.target.checked);
    saveJson(STORAGE_PREFS, state.prefs);
    if (e.target.checked) audioFx.playClick();
  });
  $('fieldBotSkin')?.addEventListener('change', (e) => {
    state.prefs.botSkin = e.target.value;
    saveJson(STORAGE_PREFS, state.prefs);
    setBotSkin(state.prefs.botSkin);
    applyBotSettings(state.prefs);
    audioFx.playClick();
  });
  $('fieldBotCompanion')?.addEventListener('change', (e) => {
    state.prefs.botCompanion = e.target.checked;
    saveJson(STORAGE_PREFS, state.prefs);
    applyBotSettings(state.prefs);
    audioFx.playClick();
  });

  $('taskForm').addEventListener('submit', (e) => {
    e.preventDefault();
    if ($('taskModal').hidden || isSubmittingTask) return;
    if (!ensureConfigured()) return;

    const pendingCheck = $('fieldNewCheck').value.trim();
    if (pendingCheck) {
      state.modalChecklist.push({ done: false, text: pendingCheck });
      $('fieldNewCheck').value = '';
    }

    const taskTitle = $('fieldTask').value.trim();
    if (!taskTitle) { $('fieldTask').focus(); return showToast('Введіть назву задачі', 'error'); }

    const repeatType = $('fieldRepeatType').value;
    let repeatValue = '';
    if (repeatType === 'weekly') {
      repeatValue = [...document.querySelectorAll('#repeatWeekdaysWrap input:checked')].map((c) => c.value).join(',');
      if (!repeatValue) return showToast('Оберіть хоча б один день тижня', 'error');
    } else if (repeatType === 'monthly' || repeatType === 'every_n') {
      repeatValue = String(Math.max(1, Number($('fieldRepeatVal').value) || 1));
    }

    const rawTags = $('fieldTags').value.trim();
    const parsedTags = rawTags ? rawTags.split(/[\s,]+/).filter(Boolean).map((t) => (t.startsWith('#') ? t : `#${t}`)) : [];
    const allTags = [...new Set([...parsedTags, ...extractTags($('fieldNotes').value)])];

    const sphere = $('fieldSphere').value;
    const rawStatus = $('fieldStatus').value;
    const priority = $('fieldPriority').value;
    let deadline = $('fieldDeadline').value.trim();
    if (repeatType !== 'none' && !deadline) deadline = getOffsetDateStr(0);
    const time = $('fieldTime').value.trim();
    const doneChecked = $('fieldDone').checked;
    const wantCalendar = !$('fieldAddToCalendar').disabled && $('fieldAddToCalendar').checked;

    if (wantCalendar && !deadline) { $('fieldDeadline').focus(); return showToast('Вкажіть дедлайн для Календаря', 'error'); }

    isSubmittingTask = true;
    if ($('btnSaveTask')) $('btnSaveTask').disabled = true;

    const existing = state.editingRow !== null ? findByRow(state.editingRow) : null;
    const prevMeta = existing ? parseTaskMeta(existing.notes) : null;
    const serializedNotes = serializeTaskMeta({
      cleanNotes: $('fieldNotes').value.trim(),
      checklist: state.modalChecklist,
      tags: allTags,
      pinned: $('fieldPinned').checked,
      repeat: { type: repeatType, value: repeatValue },
      pos: prevMeta ? prevMeta.pos : null,
      starLink: prevMeta ? prevMeta.starLink : null
    });

    if (state.editingRow === null) {
      const synced = reconcileClientDoneStatus(false, rawStatus, false, 'Фокус', 'status');
      state.tasks.push({
        row: nextTempRow(), done: synced.done, sphere, task: taskTitle,
        status: synced.status, priority, deadline, time, notes: serializedNotes, inCalendar: wantCalendar
      });
      if (state.activeStatus !== synced.status && window.innerWidth < 960) state.activeStatus = synced.status;
      saveCache(); render(); closeModal('taskModal', () => resetDeleteConfirm(state)); audioFx.playSuccess();
      enqueueOfflineOrSend(state, {
        action: 'create',
        fields: { sphere, task: taskTitle, status: synced.status, priority, deadline, time, notes: serializedNotes, addToCalendar: wantCalendar },
        successText: 'Задачу створено'
      }, syncCallbacks);
      return;
    }

    if (!existing) return closeModal('taskModal', () => resetDeleteConfirm(state));
    const expectedTask = existing.task;
    const row = existing.row;
    const synced = reconcileClientDoneStatus(doneChecked, rawStatus, existing.done, existing.status, 'both');
    Object.assign(existing, {
      done: synced.done, sphere, task: taskTitle, status: synced.status,
      priority, deadline, time, notes: serializedNotes, inCalendar: existing.inCalendar || wantCalendar
    });
    saveCache(); render(); closeModal('taskModal', () => resetDeleteConfirm(state)); audioFx.playSuccess();
    enqueueOfflineOrSend(state, {
      action: 'update', targetRow: row, expectedTask,
      fields: { done: synced.done, sphere, task: taskTitle, status: synced.status, priority, deadline, time, notes: serializedNotes, addToCalendar: wantCalendar },
      successText: 'Зміни збережено'
    }, syncCallbacks);
  });

  $('btnDeleteTask').addEventListener('click', () => {
    if (state.editingRow === null) return;
    const delBtn = $('btnDeleteTask');
    if (!delBtn.classList.contains('is-confirming')) {
      delBtn.classList.add('is-confirming');
      delBtn.textContent = 'Точно видалити?';
      state.deleteConfirmTimer = setTimeout(() => resetDeleteConfirm(state), 3200);
      return;
    }
    const row = state.editingRow;
    closeModal('taskModal', () => resetDeleteConfirm(state));
    deleteTaskWithUndo(ctx, row);
  });

  initSettingsModal(ctx);
  document.querySelectorAll('[data-close]').forEach((btn) => btn.addEventListener('click', () => closeModal(btn.dataset.close, () => resetDeleteConfirm(state))));
  document.querySelectorAll('.modal-backdrop').forEach((bd) => bd.addEventListener('click', (e) => { if (e.target === bd) closeModal(bd.id, () => resetDeleteConfirm(state)); }));
}
