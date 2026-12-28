import test from 'node:test';
import assert from 'node:assert/strict';

import { collectRadarData, getBotSpriteSrc } from '../js/bot-roam.js';
import { initAiStickies, STORAGE_AI_STICKIES } from '../js/ai-companion.js';
import { extractPlanContent, appendImagesToBody, removeImageFromBody, normalizePlanItem } from '../js/planning-store.js';
import { renderPlanCard, renderPlanDetailModal } from '../js/planning-media.js';
import { renderMiniCalendar, renderCompactHistory, renderJournalWorkspace } from '../js/day-journal.js';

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

test('planning-store.js & planning-media.js: extracts images, builds compact cards, modal gallery & escapes XSS', () => {
  const rawBody = [
    'Ідея інтерфейсу <img src=x onerror=alert(1)>',
    '![[attachments/img-2026-12-28-ab12.jpg]]',
    '![Реф](https://example.com/ref.png)',
    '![bad](javascript:alert(1))',
    '- [x] Крок 1 [Short]',
    '- [ ] Крок 2 [Mid]'
  ].join('\n');

  const parsed = extractPlanContent(rawBody);
  assert.equal(parsed.images.length, 2);
  assert.equal(parsed.images[0].kind, 'obsidian');
  assert.equal(parsed.images[0].path, 'attachments/img-2026-12-28-ab12.jpg');
  assert.equal(parsed.images[1].kind, 'url');
  assert.equal(parsed.steps.length, 2);
  assert.ok(!parsed.prose.includes('![[attachments/'));

  const appended = appendImagesToBody('Нотатка', ['![[attachments/new.jpg]]']);
  assert.ok(appended.includes('![[attachments/new.jpg]]'));
  const removed = removeImageFromBody(appended, '![[attachments/new.jpg]]');
  assert.equal(removed, 'Нотатка');

  const item = normalizePlanItem({
    id: 'p1',
    title: '<script>xss()</script> Редизайн',
    body: rawBody,
    stage: 'thinking',
    sphere: 'Життя',
    tags: ['ui', 'ux', 'design', 'extra'],
    date: '2026-12-28'
  });

  const cardHtml = renderPlanCard(item, { busyId: '' });
  assert.ok(cardHtml.includes('plan-card-cover'));
  assert.ok(cardHtml.includes('plan-cover-more">+1</span>'));
  assert.ok(cardHtml.includes('plan-progress-txt">1/2</span>'));
  assert.ok(cardHtml.includes('+1</span>'));
  assert.ok(cardHtml.includes('&lt;script&gt;xss()&lt;/script&gt;'));
  assert.ok(!cardHtml.includes('<script>xss()'));

  const modalHtml = renderPlanDetailModal(item, { editingId: '', busyId: '', uploadingId: '', deleteConfirmId: '', promoteCol: 'Sort' });
  assert.ok(modalHtml.includes('plan-detail-gallery'));
  assert.ok(modalHtml.includes('data-action="plan-attach-photo"'));
  assert.ok(modalHtml.includes('data-action="plan-remove-image"'));
  assert.ok(!modalHtml.includes('<img src=x onerror=alert(1)>'));
});

test('day-journal.js: 2-column workspace, mini-calendar heatmap, search history, habit chips, matrix modal & XSS', () => {
  const journal = {
    habits: [
      { id: 'h1', name: 'Спорт', active: true },
      { id: 'h2', name: '<b>Читання</b>', active: true }
    ],
    monthFocus: { '2026-12': 'Закрити реліз' },
    monthReview: { '2026-12': 'Добре пройшло' },
    entries: {
      '2026-12-28': { date: '2026-12-28', rating: 9, focus: 'Редизайн', doneHabits: ['h1'], wins: 'Зробив UI', blockers: '', note: 'Чудовий день <script>alert(1)</script>', analysis: 'Стан і емоції:\nСпокійно' },
      '2026-12-27': { date: '2026-12-27', rating: 3, focus: '', doneHabits: [], wins: '', blockers: 'Втома', note: 'Складний день крипта', analysis: '' }
    }
  };

  const calHtml = renderMiniCalendar(journal, '2026-12-28', '2026-12-28', '2026-12');
  assert.ok(calHtml.includes('data-date="2026-12-28"'));
  assert.ok(calHtml.includes('tone-high'));
  assert.ok(calHtml.includes('tone-low'));
  assert.ok(calHtml.includes('is-selected'));

  const histAll = renderCompactHistory(journal, '2026-12-28', '2026-12-28', '', false);
  assert.ok(histAll.includes('jrn-badge-ai'));
  assert.ok(histAll.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!histAll.includes('<script>alert(1)</script>'));

  const histFiltered = renderCompactHistory(journal, '2026-12-28', '2026-12-28', 'крипта', false);
  assert.ok(histFiltered.includes('2026-12-27'));
  assert.ok(!histFiltered.includes('Чудовий день'));

  const wsHtml = renderJournalWorkspace({
    journal,
    dayDate: '2026-12-28',
    journalSideTab: 'history',
    journalMobileTab: 'entry',
    journalMatrixOpen: true
  }, { date: '2026-12-28' });

  assert.ok(wsHtml.includes('jrn-layout'));
  assert.ok(wsHtml.includes('jrn-habit-chip is-done'));
  assert.ok(wsHtml.includes('&lt;b&gt;Читання&lt;/b&gt;'));
  assert.ok(wsHtml.includes('jrn-matrix-backdrop'));
  assert.ok(wsHtml.includes('jrn-mobile-tabs'));
});
