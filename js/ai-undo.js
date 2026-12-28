import { STORAGE_JOURNAL, saveJson, getTodayLocal } from './utils.js';
import { enqueueOfflineOrSend } from './api.js';
import { audioFx } from './fx.js';
import { showToast } from './ui.js';
import { makeUndoToast } from './undo-stack.js';

export function captureAiBatchSnapshot(actions, state) {
  const list = Array.isArray(actions) ? actions : [];
  const updatedTasks = [];
  const deletedTasks = [];
  const seenUpdateRows = new Set();
  const seenDeleteRows = new Set();
  const journalDays = {};
  let journalMeta = null;

  for (const a of list) {
    if (!a || !a.type) continue;
    if (a.type === 'task_update' || a.type === 'task_done') {
      const rowNum = Number(a.row);
      if (seenUpdateRows.has(rowNum)) continue;
      const task = (state.tasks || []).find((x) => x.row === rowNum);
      if (task) {
        seenUpdateRows.add(rowNum);
        updatedTasks.push({ prev: structuredClone(task), currentTask: task.task });
      }
    } else if (a.type === 'task_delete') {
      const rowNum = Number(a.row);
      if (seenDeleteRows.has(rowNum)) continue;
      const task = (state.tasks || []).find((x) => x.row === rowNum);
      if (task) {
        seenDeleteRows.add(rowNum);
        deletedTasks.push(structuredClone(task));
      }
    } else if (a.type === 'journal_day') {
      const targetDate = a.date || getTodayLocal().date;
      if (!Object.prototype.hasOwnProperty.call(journalDays, targetDate)) {
        const existing = state.journal?.entries?.[targetDate];
        journalDays[targetDate] = existing
          ? structuredClone(existing)
          : { rating: null, focus: '', doneHabits: [], wins: '', blockers: '' };
      }
    } else if ((a.type === 'journal_month' || String(a.type).startsWith('habit_')) && !journalMeta) {
      journalMeta = structuredClone({
        habits: state.journal?.habits || [],
        monthFocus: state.journal?.monthFocus || {},
        monthReview: state.journal?.monthReview || {}
      });
    }
  }

  return {
    updatedTasks,
    deletedTasks,
    createdTasks: [],
    journalDays,
    journalMeta,
    hasReversible: false
  };
}

export function finalizeAiSnapshot(snapshot, state) {
  if (!snapshot) return snapshot;
  for (const item of snapshot.updatedTasks) {
    const cur = (state.tasks || []).find((x) => x.row === item.prev.row);
    if (cur) item.currentTask = cur.task;
  }
  snapshot.hasReversible = Boolean(
    snapshot.updatedTasks.length ||
    snapshot.deletedTasks.length ||
    snapshot.createdTasks.length ||
    Object.keys(snapshot.journalDays).length ||
    snapshot.journalMeta
  );
  return snapshot;
}

export function revertAiBatch(snapshot, ctx) {
  if (!snapshot || !snapshot.hasReversible || !ctx) return false;
  snapshot.hasReversible = false;

  const { state, saveCache, render, syncCallbacks, nextTempRow } = ctx;

  for (const created of [...snapshot.createdTasks].reverse()) {
    let idx = state.tasks.findIndex((x) => x.row === created.row);
    if (idx === -1) idx = state.tasks.findIndex((x) => x.task === created.task);
    if (idx === -1) continue;
    const target = state.tasks[idx];
    state.tasks.splice(idx, 1);
    enqueueOfflineOrSend(state, {
      action: 'delete',
      targetRow: target.row,
      expectedTask: target.task
    }, syncCallbacks);
  }

  for (const item of snapshot.updatedTasks) {
    const prev = item.prev;
    const cur =
      state.tasks.find((x) => x.row === prev.row) ||
      state.tasks.find((x) => x.task === item.currentTask);
    if (!cur) continue;
    const expectedTask = cur.task;
    const targetRow = cur.row;
    Object.assign(cur, structuredClone(prev), { row: targetRow });
    enqueueOfflineOrSend(state, {
      action: 'update',
      targetRow,
      expectedTask,
      fields: {
        done: prev.done,
        sphere: prev.sphere,
        task: prev.task,
        status: prev.status,
        priority: prev.priority,
        deadline: prev.deadline,
        time: prev.time,
        notes: prev.notes
      }
    }, syncCallbacks);
  }

  for (const prev of snapshot.deletedTasks) {
    const restored = { ...structuredClone(prev), row: nextTempRow() };
    state.tasks.push(restored);
    enqueueOfflineOrSend(state, {
      action: 'create',
      fields: {
        sphere: restored.sphere,
        task: restored.task,
        status: restored.status,
        priority: restored.priority,
        deadline: restored.deadline,
        time: restored.time,
        notes: restored.notes,
        addToCalendar: false
      }
    }, syncCallbacks);
  }

  for (const [date, entry] of Object.entries(snapshot.journalDays || {})) {
    if (!state.journal.entries) state.journal.entries = {};
    state.journal.entries[date] = structuredClone(entry);
    enqueueOfflineOrSend(state, {
      action: 'saveJournalDay',
      fields: {
        date,
        rating: entry.rating,
        focus: entry.focus,
        doneHabits: entry.doneHabits,
        wins: entry.wins,
        blockers: entry.blockers,
        note: entry.note || '',
        analysis: entry.analysis || ''
      }
    }, syncCallbacks);
  }

  if (snapshot.journalMeta) {
    state.journal.habits = structuredClone(snapshot.journalMeta.habits || []);
    state.journal.monthFocus = structuredClone(snapshot.journalMeta.monthFocus || {});
    state.journal.monthReview = structuredClone(snapshot.journalMeta.monthReview || {});
    enqueueOfflineOrSend(state, {
      action: 'saveJournalMeta',
      fields: {
        habits: state.journal.habits,
        monthFocus: state.journal.monthFocus,
        monthReview: state.journal.monthReview
      }
    }, syncCallbacks);
  }

  saveCache();
  saveJson(STORAGE_JOURNAL, state.journal);
  render();
  audioFx.playClick();
  showToast('Зміни ШІ скасовано', 'success');
  return true;
}

export function buildAiUndoToastOpts(res, msg, ctx, onAfterRevert) {
  if (!res || res.appliedCount <= 0 || !res.undoSnapshot?.hasReversible) return null;
  return makeUndoToast('Зміни ШІ', () => {
    if (!revertAiBatch(res.undoSnapshot, ctx)) return;
    if (msg) msg.applied = false;
    onAfterRevert?.();
  }, 5500);
}

