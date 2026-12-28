// Глобальний стек скасування дій (Undo / Ctrl+Z + кнопка в шапці + тости)

const MAX_UNDO_ITEMS = 25;
const stack = [];
const listeners = new Set();
let seq = 1;

function notify() {
  const top = peekUndo();
  const count = stack.length;
  for (const fn of listeners) {
    try { fn({ top, count }); } catch (_) {}
  }
}

export function peekUndo() {
  if (!stack.length) return null;
  const item = stack[stack.length - 1];
  return { id: item.id, label: item.label };
}

export function getUndoCount() {
  return stack.length;
}

export function subscribeUndo(fn) {
  if (typeof fn !== 'function') return () => {};
  listeners.add(fn);
  try { fn({ top: peekUndo(), count: stack.length }); } catch (_) {}
  return () => listeners.delete(fn);
}

export function pushUndo({ label, undo }) {
  if (typeof undo !== 'function') return null;
  const id = `u_${seq++}`;
  stack.push({ id, label: String(label || 'дію'), undo });
  if (stack.length > MAX_UNDO_ITEMS) stack.shift();
  notify();
  return id;
}

export function removeUndoById(id) {
  const idx = stack.findIndex((x) => x.id === id);
  if (idx < 0) return false;
  stack.splice(idx, 1);
  notify();
  return true;
}

export function runUndoById(id) {
  const idx = stack.findIndex((x) => x.id === id);
  if (idx < 0) return { ok: false, label: '' };
  const [item] = stack.splice(idx, 1);
  notify();
  try {
    item.undo();
    return { ok: true, label: item.label };
  } catch (_) {
    return { ok: false, label: item.label };
  }
}

export function popUndo() {
  if (!stack.length) return { ok: false, label: '' };
  const item = stack.pop();
  notify();
  try {
    item.undo();
    return { ok: true, label: item.label };
  } catch (_) {
    return { ok: false, label: item.label };
  }
}

export function clearUndoStack() {
  if (!stack.length) return;
  stack.length = 0;
  notify();
}

export function makeUndoToast(label, undoFn, durationMs = 5500) {
  const id = pushUndo({ label, undo: undoFn });
  if (!id) return null;
  return {
    id,
    label: 'Скасувати',
    durationMs,
    onClick: () => runUndoById(id)
  };
}
