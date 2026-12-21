// Командна палітра Ctrl+K / Cmd+K зі швидким парсером задач, пошуком і переходами
import { escapeHtml, getTodayLocal } from './utils.js';
import { parseQuickTaskInput } from './quick-parser.js';
import { startFocusTimer } from './timers-dock.js';
import { audioFx } from './fx.js';

const $ = (id) => document.getElementById(id);

let ctxRef = null;
let selectedIdx = 0;
let currentItems = [];

function buildCommands(ctx) {
  return [
    { id: 'cmd-timer-25', icon: '⏱', label: 'Запустити фокус-таймер 25 хв', hint: 'Таймер', run: () => { startFocusTimer(25, 'Фокус-сесія'); ctx.showToast('Фокус-таймер на 25 хв запущено', 'success'); } },
    { id: 'cmd-view-day', icon: '☀', label: 'Перейти у вкладку «День» (ритуал, звички, тайм-блокінг)', hint: 'День', run: () => ctx.switchView('day') },
    { id: 'cmd-view-board', icon: '▦', label: 'Перейти на «Дошку» (Канбан)', hint: 'Дошка', run: () => ctx.switchView('board') },
    { id: 'cmd-view-planning', icon: '✎', label: 'Перейти в «Планування» (думки, ідеї, ШІ-розбір)', hint: 'План', run: () => ctx.switchView('planning') },
    { id: 'cmd-view-calendar', icon: '📅', label: 'Перейти в «Календар»', hint: 'Календар', run: () => ctx.switchView('calendar') },
    { id: 'cmd-view-dashboard', icon: '📊', label: 'Перейти в «Дашборд» (аналітика)', hint: 'Дашборд', run: () => ctx.switchView('dashboard') },
    { id: 'cmd-view-kovcheg', icon: '⛵', label: 'Перейти в «Ковчег» (Октагон, Острови, ШІ-Штурман)', hint: 'Ковчег', run: () => ctx.switchView('kovcheg') },
    { id: 'cmd-ai', icon: '🤖', label: 'Відкрити ШІ-асистента (голос / скріншоти)', hint: 'Ctrl+J', run: () => ctx.openAiAssistant() },
    { id: 'cmd-refresh', icon: '↻', label: 'Оновити дані з Google Таблиці', hint: 'R', run: () => ctx.refreshFromServer(false) },
    { id: 'cmd-settings', icon: '⚙', label: 'Відкрити налаштування', hint: 'Налаштування', run: () => ctx.openSettings() }
  ];
}

function renderParserPreview(raw) {
  const previewBox = $('cmdkPreview');
  const chipsEl = $('cmdkParsedChips');
  if (!previewBox || !chipsEl) return;

  const trimmed = raw.trim();
  if (!trimmed) {
    previewBox.hidden = true;
    return;
  }

  const parsed = parseQuickTaskInput(trimmed, getTodayLocal().date);
  const chips = [];
  if (parsed.dateLabel) chips.push(`<span class="cmdk-chip is-sky">📅 ${escapeHtml(parsed.dateLabel)}</span>`);
  if (parsed.time) chips.push(`<span class="cmdk-chip is-sky">🕒 ${escapeHtml(parsed.time)}</span>`);
  if (parsed.priority) {
    const pCls = parsed.priority === 'Високий' ? 'is-danger' : parsed.priority === 'Середній' ? 'is-amber' : '';
    chips.push(`<span class="cmdk-chip ${pCls}">● ${escapeHtml(parsed.priority)}</span>`);
  }
  if (parsed.sphere) {
    const sCls = parsed.sphere === 'Крипта' ? 'is-amber' : parsed.sphere === 'Навчання' ? 'is-sky' : 'is-green';
    chips.push(`<span class="cmdk-chip ${sCls}">${escapeHtml(parsed.sphere)}</span>`);
  }
  parsed.tags.forEach((t) => chips.push(`<span class="cmdk-chip is-purple">${escapeHtml(t)}</span>`));

  previewBox.hidden = false;
  chipsEl.innerHTML = chips.length
    ? chips.join('')
    : '<span class="cmdk-hint-inline">Підказка: додай <code>завтра 18:00</code>, <code>!в</code> або <code>#крипта</code></span>';
}

function buildItems(query) {
  const ctx = ctxRef;
  if (!ctx) return [];
  const q = query.trim();
  const qLower = q.toLowerCase();
  const items = [];

  if (q) {
    const parsed = parseQuickTaskInput(q, getTodayLocal().date);
    items.push({
      id: 'create-quick',
      icon: '＋',
      label: `Створити у Фокус: ${parsed.task}`,
      hint: 'Enter',
      isCreate: true,
      run: () => ctx.createQuickTask('Фокус', q)
    });

    const matchedTasks = (ctx.state.tasks || [])
      .filter((t) => !t.done && (
        String(t.task || '').toLowerCase().includes(qLower) ||
        String(t.notes || '').toLowerCase().includes(qLower) ||
        String(t.sphere || '').toLowerCase().includes(qLower)
      ))
      .slice(0, 5);

    matchedTasks.forEach((t) => {
      items.push({
        id: `task-${t.row}`,
        icon: '○',
        label: t.task,
        hint: `${t.sphere} · ${t.status}`,
        run: () => ctx.openTask(t)
      });
    });
  }

  const cmds = buildCommands(ctx).filter((c) => !q || c.label.toLowerCase().includes(qLower) || c.hint.toLowerCase().includes(qLower));
  items.push(...cmds);
  return items;
}

function renderList() {
  const input = $('cmdkInput');
  const listEl = $('cmdkList');
  if (!input || !listEl) return;

  const q = input.value || '';
  renderParserPreview(q);
  currentItems = buildItems(q);
  if (selectedIdx >= currentItems.length) selectedIdx = 0;

  listEl.innerHTML = currentItems.map((item, idx) => `
    <button type="button" class="cmdk-item${idx === selectedIdx ? ' is-selected' : ''}${item.isCreate ? ' is-create' : ''}" data-cmdk-idx="${idx}">
      <span class="cmdk-item-main">
        <span class="cmdk-item-icon" aria-hidden="true">${escapeHtml(item.icon)}</span>
        <span class="cmdk-item-label">${escapeHtml(item.label)}</span>
      </span>
      <span class="cmdk-kbd">${escapeHtml(item.hint)}</span>
    </button>`).join('');
}

function executeIndex(idx) {
  const item = currentItems[idx];
  if (!item) return;
  closeCommandPalette();
  audioFx.playClick();
  item.run();
}

export function openCommandPalette() {
  const modal = $('cmdkModal');
  const input = $('cmdkInput');
  if (!modal || !input) return;
  modal.hidden = false;
  requestAnimationFrame(() => modal.classList.add('is-open'));
  input.value = '';
  selectedIdx = 0;
  renderList();
  setTimeout(() => input.focus(), 10);
}

export function closeCommandPalette() {
  const modal = $('cmdkModal');
  if (!modal || modal.hidden) return;
  modal.classList.remove('is-open');
  modal.hidden = true;
}

export function isCommandPaletteOpen() {
  const modal = $('cmdkModal');
  return Boolean(modal && !modal.hidden);
}

export function initCommandPalette(ctx) {
  ctxRef = ctx;
  const modal = $('cmdkModal');
  const input = $('cmdkInput');
  const listEl = $('cmdkList');
  if (!modal || !input || !listEl) return;

  $('btnCmdPalette')?.addEventListener('click', () => {
    audioFx.playClick();
    openCommandPalette();
  });

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeCommandPalette();
  });

  input.addEventListener('input', () => {
    selectedIdx = 0;
    renderList();
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (currentItems.length) {
        selectedIdx = (selectedIdx + 1) % currentItems.length;
        renderList();
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (currentItems.length) {
        selectedIdx = (selectedIdx - 1 + currentItems.length) % currentItems.length;
        renderList();
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      executeIndex(selectedIdx);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      closeCommandPalette();
    }
  });

  listEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-cmdk-idx]');
    if (!btn) return;
    executeIndex(Number(btn.dataset.cmdkIdx));
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') {
      e.preventDefault();
      if (isCommandPaletteOpen()) closeCommandPalette();
      else openCommandPalette();
    }
  });
}
