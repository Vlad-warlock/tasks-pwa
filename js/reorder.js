import {
  STORAGE_PREFS, saveJson, reconcileClientDoneStatus, sortColumnTasks
} from './utils.js';
import { parseTaskMeta, serializeTaskMeta } from './notes-meta.js';
import { audioFx } from './fx.js';
import { enqueueOfflineOrSend } from './api.js';
import { showToast } from './ui.js';

const $ = (id) => document.getElementById(id);
const POS_STEP = 1000;

function getPinGroup(state, status, isPinned, excludeRow = null) {
  const metaMap = new Map();
  const list = state.tasks.filter((t) => {
    if (t.status !== status) return false;
    if (excludeRow !== null && t.row === excludeRow) return false;
    const meta = parseTaskMeta(t.notes);
    if (Boolean(meta.pinned) !== isPinned) return false;
    metaMap.set(t.row, meta);
    return true;
  });
  return sortColumnTasks(list, status, (t) => metaMap.get(t.row), 'default');
}

function computePosUpdates(ordered, draggedTask, draggedPos, insertIdx) {
  const updates = new Map();
  const prev = ordered[insertIdx - 1] || null;
  const next = ordered[insertIdx + 1] || null;
  const prevPos = prev ? parseTaskMeta(prev.notes).pos : null;
  const nextPos = next ? parseTaskMeta(next.notes).pos : null;

  if (!prev) {
    updates.set(draggedTask, nextPos !== null ? nextPos - POS_STEP : POS_STEP);
    return updates;
  }
  if (prevPos !== null && nextPos !== null) {
    if (nextPos - prevPos >= 2) {
      updates.set(draggedTask, Math.floor((prevPos + nextPos) / 2));
      return updates;
    }
    let seq = POS_STEP;
    for (const t of ordered) {
      const tPos = t === draggedTask ? draggedPos : parseTaskMeta(t.notes).pos;
      if (t === draggedTask || tPos !== null) {
        updates.set(t, seq);
        seq += POS_STEP;
      }
    }
    return updates;
  }
  if (prevPos !== null) {
    updates.set(draggedTask, prevPos + POS_STEP);
    return updates;
  }

  let lastPosIdx = -1;
  let basePos = 0;
  for (let i = insertIdx - 1; i >= 0; i--) {
    const p = parseTaskMeta(ordered[i].notes).pos;
    if (p !== null) { lastPosIdx = i; basePos = p; break; }
  }
  let seq = basePos;
  for (let i = lastPosIdx + 1; i <= insertIdx; i++) {
    seq += POS_STEP;
    updates.set(ordered[i], seq);
  }
  return updates;
}

export function reorderTaskInColumn(ctx, draggedRow, targetStatus, targetRow = null, place = 'end') {
  const { state, saveCache, render, ensureConfigured, syncCallbacks, quickChangeStatus } = ctx;
  if (!ensureConfigured()) return false;
  const draggedTask = state.tasks.find((t) => t.row === Number(draggedRow));
  if (!draggedTask) return false;
  if (targetStatus === 'Готово') {
    quickChangeStatus(draggedTask.row, 'Готово');
    return true;
  }

  const sameCol = draggedTask.status === targetStatus;
  if (sameCol && state.sortBy && state.sortBy !== 'default') {
    state.sortBy = 'default';
    state.prefs.sortBy = 'default';
    saveJson(STORAGE_PREFS, state.prefs);
    if ($('sortTasks')) $('sortTasks').value = 'default';
    if ($('mobileSortTasks')) $('mobileSortTasks').value = 'default';
    showToast('Сортування: За замовчуванням');
  }

  const draggedMeta = parseTaskMeta(draggedTask.notes);
  const isPinned = Boolean(draggedMeta.pinned);
  const group = getPinGroup(state, targetStatus, isPinned, draggedTask.row);

  let insertIdx = group.length;
  if (targetRow !== null && targetRow !== undefined) {
    const idx = group.findIndex((t) => t.row === Number(targetRow));
    if (idx !== -1) insertIdx = place === 'after' ? idx + 1 : idx;
    else insertIdx = isPinned ? group.length : 0;
  }

  if (sameCol) {
    const currentIdx = getPinGroup(state, targetStatus, isPinned).findIndex((t) => t.row === draggedTask.row);
    if (currentIdx === insertIdx) return false;
  }

  const ordered = group.slice();
  ordered.splice(insertIdx, 0, draggedTask);
  const updates = computePosUpdates(ordered, draggedTask, draggedMeta.pos, insertIdx);

  const newDraggedNotes = serializeTaskMeta({ ...draggedMeta, pos: updates.get(draggedTask) });
  draggedTask.notes = newDraggedNotes;
  const expectedTask = draggedTask.task;
  if (!sameCol) {
    const next = reconcileClientDoneStatus(draggedTask.done, targetStatus, draggedTask.done, draggedTask.status, 'status');
    draggedTask.done = next.done;
    draggedTask.status = next.status;
    enqueueOfflineOrSend(state, { action: 'update', targetRow: draggedTask.row, expectedTask, fields: { status: next.status, notes: newDraggedNotes } }, syncCallbacks);
  } else {
    enqueueOfflineOrSend(state, { action: 'update', targetRow: draggedTask.row, expectedTask, fields: { notes: newDraggedNotes } }, syncCallbacks);
  }

  for (const [t, posVal] of updates.entries()) {
    if (t === draggedTask) continue;
    const m = parseTaskMeta(t.notes);
    if (m.pos === posVal) continue;
    m.pos = posVal;
    t.notes = serializeTaskMeta(m);
    enqueueOfflineOrSend(state, { action: 'update', targetRow: t.row, expectedTask: t.task, fields: { notes: t.notes } }, syncCallbacks);
  }

  saveCache();
  render();
  audioFx.playClick();
  return true;
}

export function syncModalOrderBtns(state, task) {
  const wrap = $('modalOrderWrap');
  if (!wrap) return;
  if (!task || task.status === 'Готово') {
    wrap.hidden = true;
    return;
  }
  const isPinned = Boolean(parseTaskMeta(task.notes).pinned);
  const group = getPinGroup(state, task.status, isPinned);
  const idx = group.findIndex((t) => t.row === task.row);
  wrap.hidden = idx === -1 || group.length < 2;
  if (wrap.hidden) return;
  $('btnMoveTaskUp').disabled = idx <= 0;
  $('btnMoveTaskDown').disabled = idx >= group.length - 1;
}

export function shiftTaskInColumn(ctx, row, delta) {
  const { state } = ctx;
  if (row === null || row === undefined) return;
  const task = state.tasks.find((t) => t.row === Number(row));
  if (!task || task.status === 'Готово') return;
  const isPinned = Boolean(parseTaskMeta(task.notes).pinned);
  const group = getPinGroup(state, task.status, isPinned);
  const idx = group.findIndex((t) => t.row === task.row);
  const nextIdx = idx + delta;
  if (idx === -1 || nextIdx < 0 || nextIdx >= group.length) return;
  reorderTaskInColumn(ctx, task.row, task.status, group[nextIdx].row, delta < 0 ? 'before' : 'after');
  syncModalOrderBtns(state, task);
}

export function initModalOrderControls(ctx) {
  $('btnMoveTaskUp')?.addEventListener('click', () => shiftTaskInColumn(ctx, ctx.state.editingRow, -1));
  $('btnMoveTaskDown')?.addEventListener('click', () => shiftTaskInColumn(ctx, ctx.state.editingRow, 1));
}

export function initBoardDragDrop(board, ctx) {
  let draggedRow = null;
  let dropTargetRow = null;
  let dropPlace = 'end';

  const clearIndicators = () => {
    board.querySelectorAll('.column.is-drop-target').forEach((c) => c.classList.remove('is-drop-target'));
    board.querySelectorAll('.task-card.is-drop-before, .task-card.is-drop-after').forEach((c) => {
      c.classList.remove('is-drop-before', 'is-drop-after');
    });
  };

  board.addEventListener('dragstart', (e) => {
    const card = e.target.closest('.task-card');
    if (!card) return;
    draggedRow = Number(card.dataset.row);
    dropTargetRow = null;
    dropPlace = 'end';
    card.classList.add('is-dragging');
    if (e.dataTransfer) {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', String(draggedRow));
    }
  });

  board.addEventListener('dragend', (e) => {
    e.target.closest('.task-card')?.classList.remove('is-dragging');
    draggedRow = null;
    dropTargetRow = null;
    clearIndicators();
  });

  const findGapTarget = (col, clientY) => {
    const cards = [...col.querySelectorAll('.task-list .task-card')].filter((c) => Number(c.dataset.row) !== draggedRow);
    if (!cards.length) return { card: null, place: 'end' };
    for (const c of cards) {
      const r = c.getBoundingClientRect();
      if (clientY < r.top + r.height / 2) return { card: c, place: 'before' };
    }
    return { card: cards[cards.length - 1], place: 'after' };
  };

  board.addEventListener('dragover', (e) => {
    const col = draggedRow !== null ? e.target.closest('.column[data-drop-status]') : null;
    if (!col) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
    board.querySelectorAll('.column.is-drop-target').forEach((c) => { if (c !== col) c.classList.remove('is-drop-target'); });
    col.classList.add('is-drop-target');

    const directCard = e.target.closest('.task-card');
    let targetCard = null;
    let nextPlace = 'end';

    if (col.dataset.dropStatus !== 'Готово') {
      if (directCard && Number(directCard.dataset.row) !== draggedRow) {
        const rect = directCard.getBoundingClientRect();
        targetCard = directCard;
        nextPlace = e.clientY < rect.top + rect.height / 2 ? 'before' : 'after';
      } else if (!directCard) {
        const gap = findGapTarget(col, e.clientY);
        targetCard = gap.card;
        nextPlace = gap.place;
      }
    }

    board.querySelectorAll('.task-card.is-drop-before, .task-card.is-drop-after').forEach((c) => {
      if (c !== targetCard) c.classList.remove('is-drop-before', 'is-drop-after');
    });

    if (targetCard) {
      dropPlace = nextPlace;
      dropTargetRow = Number(targetCard.dataset.row);
      targetCard.classList.toggle('is-drop-before', dropPlace === 'before');
      targetCard.classList.toggle('is-drop-after', dropPlace === 'after');
    } else {
      dropTargetRow = null;
      dropPlace = 'end';
    }
  });

  board.addEventListener('dragleave', (e) => {
    const col = e.target.closest('.column[data-drop-status]');
    if (col && !col.contains(e.relatedTarget)) {
      col.classList.remove('is-drop-target');
      col.querySelectorAll('.task-card.is-drop-before, .task-card.is-drop-after').forEach((c) => {
        c.classList.remove('is-drop-before', 'is-drop-after');
      });
    }
  });

  board.addEventListener('drop', (e) => {
    const col = e.target.closest('.column[data-drop-status]');
    if (!col || draggedRow === null) return;
    e.preventDefault();
    const row = draggedRow;
    const status = col.dataset.dropStatus;
    const tRow = dropTargetRow;
    const place = dropPlace;
    draggedRow = null;
    dropTargetRow = null;
    clearIndicators();
    reorderTaskInColumn(ctx, row, status, tRow, place);
  });
}
