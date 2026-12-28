import test from 'node:test';
import assert from 'node:assert/strict';

import { computeTaskXpPreview, renderStarlightChecklist } from '../js/grimoire-ui.js';
import { normalizeKovchegState } from '../js/kovcheg-store.js';
import { renderJournalTrendCard, renderTagDonutCard } from '../js/analytics.js';
import { renderDashboardView } from '../js/views.js';

test('grimoire-ui: computeTaskXpPreview respects priority, building bonus and tailwind streak', () => {
  const kov = normalizeKovchegState({
    stats: {
      finance: { xp: 0, buildingLvl: 1 },
      intellect: { xp: 0, buildingLvl: 5 }, // +20% bonus
      discipline: { xp: 0, buildingLvl: 1 }
    }
  });
  const emptyJournal = { entries: {} };
  const today = '2026-12-28';

  const high = computeTaskXpPreview(
    { task: 'Ребаланс портфеля', sphere: 'Крипта', priority: 'Високий', notes: '' },
    kov, emptyJournal, today
  );
  assert.equal(high.statKey, 'finance');
  assert.equal(high.xp, 35);

  const low = computeTaskXpPreview(
    { task: 'Купити каву', sphere: 'Життя', priority: 'Низький', notes: '' },
    kov, emptyJournal, today
  );
  assert.equal(low.xp, 15);

  // Building lvl 5 (+20%) on Середній (25) -> 30 XP
  const boostedBuilding = computeTaskXpPreview(
    { task: 'Лекція TypeScript', sphere: 'Навчання', priority: 'Середній', notes: '' },
    kov, emptyJournal, today
  );
  assert.equal(boostedBuilding.statKey, 'intellect');
  assert.equal(boostedBuilding.xp, 30);

  // Tailwind streak >= 3 days (+20%) + building lvl 5 (+20%): 25 -> 30 -> 36 XP
  const streakJournal = {
    entries: {
      '2026-12-28': { rating: 8 },
      '2026-12-27': { rating: 7 },
      '2026-12-26': { rating: 9 }
    }
  };
  const combo = computeTaskXpPreview(
    { task: 'Лекція TypeScript', sphere: 'Навчання', priority: 'Середній', notes: '' },
    kov, streakJournal, today
  );
  assert.equal(combo.xp, 36);
});

test('grimoire-ui: renderStarlightChecklist handles empty, partial, complete and >6 nodes', () => {
  assert.equal(renderStarlightChecklist(0, 0), '');

  const partial = renderStarlightChecklist(2, 4);
  assert.ok(partial.includes('card-starlight-cl'));
  assert.ok(!partial.includes('is-complete'));
  assert.ok(partial.includes('✓ 2/4'));
  assert.equal((partial.match(/<circle /g) || []).length, 4);
  assert.equal((partial.match(/<line /g) || []).length, 3);

  const done = renderStarlightChecklist(3, 3);
  assert.ok(done.includes('is-complete'));
  assert.ok(done.includes('✓ 3/3'));

  const large = renderStarlightChecklist(5, 12);
  assert.equal((large.match(/<circle /g) || []).length, 6);
  assert.ok(large.includes('✓ 5/12'));
});

test('grimoire-phase2: Observatory charts & dashboard sphere orbs render cleanly', () => {
  const journal = {
    habits: [{ id: 'h1', name: 'Читання', active: true }],
    monthFocus: {},
    monthReview: {},
    entries: {
      '2026-12-27': { date: '2026-12-27', rating: 7, doneHabits: ['h1'] },
      '2026-12-28': { date: '2026-12-28', rating: 9, doneHabits: ['h1'] }
    }
  };
  const tasks = [
    { row: 2, done: true, sphere: 'Крипта', task: 'Аудит', status: 'Готово', priority: 'Високий', deadline: '2026-12-28', notes: '#bybit' },
    { row: 3, done: false, sphere: 'Навчання', task: 'Курс', status: 'Фокус', priority: 'Середній', deadline: '2026-12-29', notes: '' }
  ];
  const trendHtml = renderJournalTrendCard(journal, '2026-12-28', '14');
  assert.ok(trendHtml.includes('id="obsLineGrad"'));
  assert.ok(trendHtml.includes('class="obs-star-dot"'));

  const donutHtml = renderTagDonutCard(tasks, [], '2026-12-28', 'all');
  assert.ok(donutHtml.includes('class="obs-donut-ring"'));

  const dashHtml = renderDashboardView(tasks, { activeSphere: 'Усі', journal, archivedTasks: [] }, { date: '2026-12-28' });
  assert.equal((dashHtml.match(/class="dash-sphere-orb"/g) || []).length, 3);
  assert.ok(dashHtml.includes('dorbClip-0'));
  assert.ok(dashHtml.includes('dorbClip-1'));
  assert.ok(dashHtml.includes('dorbClip-2'));
});
