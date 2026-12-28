import test from 'node:test';
import assert from 'node:assert/strict';

import { collectRadarData, getBotSpriteSrc } from '../js/bot-roam.js';
import { initAiStickies, STORAGE_AI_STICKIES } from '../js/ai-companion.js';

test('bot-roam.js: collectRadarData splits overdue, today, focus without duplicates and counts habits', () => {
  const now = { date: '2026-12-28', time: '14:00' };
  const state = {
    tasks: [
      { row: 1, task: 'Старий борг', done: false, status: 'Фокус', deadline: '2026-12-26', time: '10:00' },
      { row: 7, task: 'Прострочено по часу сьогодні', done: false, status: 'Short', deadline: '2026-12-28', time: '09:00' },
      { row: 2, task: 'Сьогодні пізно', done: false, status: 'Short', deadline: '2026-12-28', time: '18:00' },
      { row: 3, task: 'Сьогодні рано', done: false, status: 'Фокус', deadline: '2026-12-28', time: '15:00' },
      { row: 4, task: 'Чистий фокус', done: false, status: 'Фокус', deadline: '2026-12-30', time: '' },
      { row: 5, task: 'Уже виконана', done: true, status: 'Готово', deadline: '2026-12-26', time: '08:00' },
      { row: 6, task: 'Беклог без дедлайну', done: false, status: 'Sort', deadline: '', time: '' }
    ],
    journal: {
      habits: [
        { id: 'h1', name: 'Спорт', active: true },
        { id: 'h2', name: 'Читання', active: true },
        { id: 'h3', name: 'Архівна', active: false }
      ],
      entries: {
        '2026-12-28': { doneHabits: ['h1'] }
      }
    }
  };

  const r = collectRadarData(state, now);
  assert.deepEqual(r.overdue.map((t) => t.row), [1, 7]);
  assert.deepEqual(r.today.map((t) => t.row), [3, 2]);
  assert.deepEqual(r.focus.map((t) => t.row), [4]);
  assert.equal(r.urgentCount, 4);
  assert.equal(r.totalCount, 5);
  assert.equal(r.habitsDone, 1);
  assert.equal(r.habitsTotal, 2);
  assert.equal(r.habitsLeft, 1);
});

test('bot-roam.js: getBotSpriteSrc resolves emotions and falls back cleanly', () => {
  assert.equal(getBotSpriteSrc('svg', 'happy'), '');
  assert.equal(getBotSpriteSrc('unknown', 'idle'), '');
  assert.equal(getBotSpriteSrc('byte', 'happy'), './icons/bots/bot-happy.png');
  assert.equal(getBotSpriteSrc('byte', 'cool'), './icons/bots/bot-cool.png');
  assert.equal(getBotSpriteSrc('byte', 'nonexistent'), './icons/bots/bot-idle.png');
  assert.equal(getBotSpriteSrc('cat', 'happy'), './icons/bots/bot-cat.png');
});

test('ai-companion.js: initAiStickies purges legacy auto-stickies and preserves manual stickies', () => {
  const store = new Map();
  const prevLS = globalThis.localStorage;
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevCSS = globalThis.CSS;

  try {
    globalThis.localStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    };
    const appended = [];
    globalThis.window = { innerWidth: 1280, innerHeight: 800 };
    globalThis.CSS = { escape: (s) => String(s) };
    globalThis.document = {
      querySelector: () => null,
      createElement: () => ({
        className: '',
        dataset: {},
        style: {},
        innerHTML: '',
        querySelector: () => null,
        addEventListener: () => {}
      }),
      body: { appendChild: (el) => appended.push(el) }
    };

    store.set(STORAGE_AI_STICKIES, JSON.stringify([
      { id: 'a1', badge: '⏰ СЬОГОДНІ', title: 'Крипта', body: 'Перевірити KuCoin' },
      { id: 'a2', badge: '🔥 ПРОСТРОЧЕНО', title: 'Крипта', body: 'Стара задача' },
      { id: 'm1', badge: '📌 ОБОВʼЯЗКОВО СЬОГОДНІ', title: 'План', body: 'Ручний стікер' },
      { id: 'm2', badge: '⏰ СЬОГОДНІ', title: 'Ручний', body: 'Спеціально закріплений', manual: true }
    ]));

    initAiStickies();
    const saved = JSON.parse(store.get(STORAGE_AI_STICKIES));
    assert.deepEqual(saved.map((s) => s.id), ['m1', 'm2']);
    assert.equal(appended.length, 2);
  } finally {
    globalThis.localStorage = prevLS;
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.CSS = prevCSS;
  }
});
