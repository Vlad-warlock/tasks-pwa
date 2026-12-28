import test from 'node:test';
import assert from 'node:assert/strict';

import {
  computeTaskXpPreview,
  renderStarlightChecklist,
  updateTopbarXpPill,
  showGrimoireLevelUpBanner
} from '../js/grimoire-ui.js';
import { normalizeKovchegState } from '../js/kovcheg-store.js';
import { createDefaultRules, migrateLegacyHabitsToRules } from '../js/rules-store.js';
import { getInitialView } from '../js/stealth-shell.js';
import { renderJournalTrendCard, renderTagDonutCard } from '../js/analytics.js';
import { renderDashboardView } from '../js/views.js';
import { applyDecomposedSteps } from '../js/roadmap-helpers.js';
import {
  pushUndo, popUndo, runUndoById, peekUndo, getUndoCount, clearUndoStack, makeUndoToast
} from '../js/undo-stack.js';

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
  assert.equal(high.statName, 'Фінанси');
  assert.equal(high.sphereHint, 'Крипта');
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

test('grimoire-polish: updateTopbarXpPill renders XP popover & showGrimoireLevelUpBanner escapes and deduplicates', () => {
  const prevDoc = globalThis.document;
  const prevSetTimeout = globalThis.setTimeout;
  const byId = new Map();
  const bodyChildren = [];

  const makeEl = (tag = 'div', id = '') => {
    const el = {
      tagName: tag.toUpperCase(),
      id,
      className: '',
      textContent: '',
      innerHTML: '',
      title: '',
      attributes: {},
      style: { setProperty(k, v) { this[k] = v; } },
      children: [],
      setAttribute(k, v) { this.attributes[k] = String(v); },
      appendChild(child) {
        this.children.push(child);
        if (child.id) byId.set(child.id, child);
        return child;
      },
      remove() {
        const idx = bodyChildren.indexOf(this);
        if (idx >= 0) bodyChildren.splice(idx, 1);
      }
    };
    if (id) byId.set(id, el);
    return el;
  };

  makeEl('button', 'topbarXpPill');
  makeEl('strong', 'topbarXpVal');
  makeEl('span', 'topbarLvlVal');
  makeEl('div', 'sbSyncSub');

  const bodyEl = {
    dataset: { themeMode: 'grimoire' },
    appendChild(child) { bodyChildren.push(child); return child; }
  };

  globalThis.document = {
    body: bodyEl,
    getElementById: (id) => byId.get(id) || null,
    createElement: (tag) => makeEl(tag),
    querySelector: (sel) => sel === '.grim-levelup-banner'
      ? bodyChildren.find((c) => c.className === 'grim-levelup-banner') || null
      : null
  };
  globalThis.setTimeout = () => 0;

  try {
    const kov = normalizeKovchegState({ stats: { finance: { xp: 90, buildingLvl: 1 } } });
    updateTopbarXpPill(kov);
    assert.equal(byId.get('topbarXpVal').textContent, 'XP 90');
    assert.equal(byId.get('topbarLvlVal').textContent, 'Рів. 1');
    assert.ok(byId.get('topbarXpPill').title.includes('ще 90 XP до Рів. 2'));
    const pop = byId.get('topbarXpPopover');
    assert.ok(pop);
    assert.ok(pop.innerHTML.includes('Рівень 1 → 2'));
    assert.ok(pop.innerHTML.includes('50%'));
    assert.ok(pop.innerHTML.includes('Ще 90 XP (90/180)'));

    showGrimoireLevelUpBanner({ level: 2, sphereName: '<Фінанси>', xp: 35, color: '#f59e0b' });
    showGrimoireLevelUpBanner({ level: 3, sphereName: 'Енергія', xp: 40, color: '#34d399' });
    assert.equal(bodyChildren.length, 1);
    assert.ok(bodyChildren[0].innerHTML.includes('Рів. 3'));
    assert.ok(bodyChildren[0].innerHTML.includes('Енергія · +40 XP'));

    showGrimoireLevelUpBanner({ level: 4, sphereName: '<script>xss</script>', xp: 10 });
    assert.equal(bodyChildren.length, 1);
    assert.ok(!bodyChildren[0].innerHTML.includes('<script>'));
    assert.ok(bodyChildren[0].innerHTML.includes('&lt;script&gt;'));
  } finally {
    globalThis.document = prevDoc;
    globalThis.setTimeout = prevSetTimeout;
  }
});

test('v4.2: migrateLegacyHabitsToRules merges habits preserving streaks & getInitialView defaults to board', () => {
  const rules = createDefaultRules();
  const journal = {
    habits: [
      { id: 'rule_r_sleep', name: 'Спати 7 год 30 хв', active: true },
      { id: 'h_custom', name: 'Контрастний душ', active: true },
      { id: 'h_dup', name: 'Ранкова зарядка', active: true }
    ],
    entries: {
      '2026-12-27': { date: '2026-12-27', doneHabits: ['h_custom', 'h_dup'] }
    }
  };
  assert.equal(migrateLegacyHabitsToRules(rules, journal), true);
  assert.ok(rules.items.some((r) => r.title === 'Контрастний душ' && r.type === 'Звичка'));
  const migratedRule = rules.items.find((r) => r.title === 'Контрастний душ');
  const migratedHabitId = `rule_${migratedRule.id}`;
  assert.ok(journal.habits.every((h) => h.id.startsWith('rule_')));
  assert.ok(journal.entries['2026-12-27'].doneHabits.includes(migratedHabitId));
  assert.ok(journal.entries['2026-12-27'].doneHabits.includes('rule_r_workout'));
  assert.equal(getInitialView(null), 'board');
});

test('roadmap-helpers: applyDecomposedSteps writes only to the selected horizon (e.g. 1m)', () => {
  const kov = normalizeKovchegState({});
  const stages = [
    { steps: ['Дефіцит калорій 300 ккал', 'Зарядка 15 хв зранку'] },
    { steps: ['Скинути 2-3 кг', 'Дефіцит калорій 300 ккал'] }
  ];
  const added = applyDecomposedSteps(kov, 'body', stages, '1m');
  assert.equal(added, 3);
  assert.equal(kov.roadmap.body['1m'].goals.length, 3);
  assert.equal(kov.roadmap.body['6m'].goals.length, 0);
  assert.equal(kov.roadmap.body['1y'].goals.length, 0);
  assert.equal(kov.roadmap.body['5y'].goals.length, 0);
});

test('undo-stack: LIFO popUndo, single-run toast callback, and clearUndoStack', () => {
  clearUndoStack();
  const log = [];
  const toast = makeUndoToast('Перша дія', () => log.push('first'));
  pushUndo({ label: 'Друга дія', undo: () => log.push('second') });
  assert.equal(getUndoCount(), 2);
  assert.equal(peekUndo().label, 'Друга дія');

  // Toast click runs only its own entry once
  toast.onClick();
  toast.onClick();
  assert.deepEqual(log, ['first']);
  assert.equal(getUndoCount(), 1);

  // Ctrl+Z pops remaining top entry
  const res = popUndo();
  assert.equal(res.ok, true);
  assert.equal(res.label, 'Друга дія');
  assert.deepEqual(log, ['first', 'second']);
  assert.equal(getUndoCount(), 0);
  assert.equal(runUndoById(toast.id).ok, false);
});
