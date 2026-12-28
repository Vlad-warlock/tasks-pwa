import test from 'node:test';
import assert from 'node:assert/strict';

import { parseTaskMeta, serializeTaskMeta } from '../js/notes-meta.js';
import {
  getIsoWeekKey,
  shouldShowWeeklyReminder,
  computeWeeklySnapshot,
  buildFallbackWeeklyReview,
  formatWeeklyReviewMarkdown,
  renderWeeklyReviewCard
} from '../js/weekly-review.js';
import { normalizeKovchegState } from '../js/kovcheg-store.js';

test('notes-meta.js: [star:stat:horizon:goalId] parse, strip & roundtrip', () => {
  const raw = 'Перевірити портфель #крипта\n- [ ] Аудит\n[pin] [repeat:weekly:1,3] [star:finance:6m:g_42]';
  const meta = parseTaskMeta(raw);
  assert.deepEqual(meta.starLink, { stat: 'finance', horizon: '6m', goalId: 'g_42' });
  assert.equal(meta.pinned, true);
  assert.ok(!meta.cleanNotes.includes('[star:'));
  assert.equal(meta.checklist.length, 1);

  const rebuilt = serializeTaskMeta(meta);
  assert.ok(rebuilt.includes('[star:finance:6m:g_42]'));
  assert.ok(rebuilt.includes('[pin]'));
  const reparsed = parseTaskMeta(rebuilt);
  assert.deepEqual(reparsed.starLink, { stat: 'finance', horizon: '6m', goalId: 'g_42' });
});

test('weekly-review.js: week key, Sun/Mon reminder, snapshot, fallback, markdown & XSS', () => {
  assert.equal(getIsoWeekKey('2026-12-27'), '2026-W52');
  // 2026-12-27 is Sunday, 2026-12-28 is Monday, 2026-12-30 is Wednesday
  assert.equal(shouldShowWeeklyReminder('2026-12-27', {}), true);
  assert.equal(shouldShowWeeklyReminder('2026-12-28', {}), true);
  assert.equal(shouldShowWeeklyReminder('2026-12-28', { '2026-W53': { weekKey: '2026-W53' } }), false);
  assert.equal(shouldShowWeeklyReminder('2026-12-30', {}), false);

  const state = {
    tasks: [
      { row: 2, sphere: 'Крипта', task: 'Закрита задача', done: true, deadline: '2026-12-26' },
      { row: 3, sphere: 'Життя', task: '<script>alert(1)</script> Прострочена', done: false, deadline: '2026-12-20' }
    ],
    journal: {
      habits: [{ id: 'h1', name: 'Спорт', active: true }],
      entries: {
        '2026-12-27': { rating: 8, wins: '<b>Крутий</b> день', habits: { h1: true } }
      }
    },
    kovcheg: normalizeKovchegState({
      roadmap: { finance: { '6m': { vision: 'Капітал', goals: [{ id: 'g1', text: 'Крок', done: true }] } } }
    }),
    weeklyReviews: {}
  };

  const snap = computeWeeklySnapshot(state, '2026-12-27');
  assert.equal(snap.doneCount, 1);
  assert.equal(snap.overdueCount, 1);
  assert.equal(snap.avgRating, 8);
  assert.equal(snap.doneGoals, 1);
  assert.equal(snap.totalGoals, 1);

  const rev = buildFallbackWeeklyReview(snap);
  assert.equal(rev.priorities.length, 3);
  assert.ok(rev.summary.includes('1 задач'));
  const md = formatWeeklyReviewMarkdown(rev);
  assert.ok(md.includes('# Тижневий огляд 2026-W52'));

  state.weeklyReviews[rev.weekKey] = rev;
  const html = renderWeeklyReviewCard(state, '2026-12-27');
  assert.ok(html.includes('id="weeklyReviewCard"'));
  assert.ok(html.includes('wr-promote-priority'));
  assert.ok(html.includes('wr-export-obsidian'));
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(!html.includes('<b>Крутий</b>'));
});
