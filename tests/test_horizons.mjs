import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizeKovchegState } from '../js/kovcheg-store.js';
import {
  getCascadeHorizons,
  analyzeCascadeGaps,
  buildStarTaskMap,
  getParentHorizonSource,
  moveGoalToHorizon
} from '../js/roadmap-helpers.js';
import { renderRoadmapMapTab, renderRoadmapHorizonsTab, createRoadmapHandlers } from '../js/roadmap-view.js';
import {
  parseHorizonsImportText,
  applyParsedHorizons,
  renderImportPreviewHtml
} from '../js/horizons-import.js';

test('roadmap-helpers: cascade order (10y -> 1m), custom weight inference & gap detector', () => {
  const kov = normalizeKovchegState({
    roadmap: {
      _horizons: [
        { id: '1m', label: '1 місяць', short: '1 міс', star: '1м', col: 'Short' },
        { id: '2w', label: '2 тижні', short: '2 тиж', star: '2т', col: 'Short' }
      ],
      finance: {
        '5y': { vision: 'Капітал $200k', goals: [{ id: 'g5', text: 'Портфель акцій', done: false }] },
        '1y': { vision: 'Дохід $3k/міс', goals: [] },
        '6m': { vision: '', goals: [] },
        '1m': { vision: '', goals: [{ id: 'g1', text: 'Ревізія витрат', done: true }] }
      },
      body: {
        '6m': { vision: 'Форма', goals: [{ id: 'gb1', text: 'Зал 3х/тиж', done: true }] }
      }
    }
  });

  const cascade = getCascadeHorizons(kov.roadmap);
  assert.deepEqual(cascade.map((h) => h.id), ['10y', '5y', '1y', '6m', '1m', '2w']);

  const gaps = analyzeCascadeGaps(kov.roadmap, cascade);
  // finance: 5y filled -> 1y (0 goals = gap), 6m (0 goals = gap), 1m (done), 2w (0 goals = gap) => 3 gaps
  // body: 6m filled -> 1m (gap), 2w (gap) => 2 gaps
  assert.equal(gaps.byStat.finance.gapCount, 3);
  assert.equal(gaps.byStat.finance.cells['1y'].state, 'gap');
  assert.equal(gaps.byStat.finance.cells['6m'].state, 'gap');
  assert.equal(gaps.byStat.finance.cells['1m'].state, 'done');
  assert.equal(gaps.byStat.body.gapCount, 2);
  assert.equal(gaps.spheresWithGaps, 2);
  assert.equal(gaps.totalGaps, 5);
  assert.deepEqual(gaps.firstGap, { stat: 'body', horizon: '1m' });

  const parent = getParentHorizonSource(kov.roadmap, 'finance', '6m', cascade);
  assert.equal(parent?.horizon.id, '1y');
  assert.ok(parent?.text.includes('Дохід $3k/міс'));
});

test('horizons-view & map inspector: live Board status badges, cascade move, inline edit & XSS safety', () => {
  const kov = normalizeKovchegState({
    roadmap: {
      finance: {
        '1y': {
          vision: 'Фінансова подушка <script>x</script>',
          goals: [
            { id: 'g1', text: 'Закрити борги', done: false, sentToBoard: true },
            { id: 'g2', text: 'Ребаланс портфеля', done: false, sentToBoard: false }
          ]
        },
        '6m': { vision: '', goals: [] }
      }
    }
  });
  const tasks = [
    { row: 42, done: false, sphere: 'Крипта', task: 'Закрити борги', status: 'Фокус', notes: '#стратегія\n[star:finance:1y:g1]' }
  ];
  const state = {
    config: {},
    prefs: { skySoundEnabled: false },
    tasks,
    archivedTasks: [],
    kovcheg: kov,
    kovchegUi: { selectedStat: 'finance', selectedHorizon: '1y', inspectorCollapsed: false }
  };

  // Live Board badge appears in BOTH Horizons cascade AND Map inspector
  const taskMap = buildStarTaskMap(tasks, []);
  assert.equal(taskMap.get('finance:1y:g1')?.status, 'Фокус');

  const horHtml = renderRoadmapHorizonsTab(state, kov);
  assert.ok(horHtml.includes('hz-matrix-card'));
  assert.ok(horHtml.includes('hz-strip'));
  assert.ok(horHtml.includes('hz-strip-card'));
  assert.ok(horHtml.includes('hz-focus-panel'));
  assert.ok(horHtml.includes('data-hz-active="1y"'));
  assert.ok(horHtml.includes('hz-goals-grid'));
  assert.ok(horHtml.includes('hz-board-badge is-focus'));
  assert.ok(horHtml.includes('data-action="hz-open-task" data-row="42"'));
  assert.ok(horHtml.includes('data-action="hz-cascade-goal"'));
  assert.ok(horHtml.includes('&lt;script&gt;x&lt;/script&gt;'));
  assert.ok(!horHtml.includes('<script>x</script>'));
  // Cascade strip order: 10y appears before 6m
  assert.ok(horHtml.indexOf('data-hz-col="10y"') < horHtml.indexOf('data-hz-col="6m"'));
  // Active horizon panel shows 1y goals while 6m (empty) does not leak into it; switching selectedHorizon changes active panel
  assert.ok(horHtml.includes('Закрити борги'));
  state.kovchegUi.selectedHorizon = '6m';
  const horHtml6m = renderRoadmapHorizonsTab(state, kov);
  assert.ok(horHtml6m.includes('data-hz-active="6m"'));
  assert.ok(!horHtml6m.includes('Ребаланс портфеля'));
  state.kovchegUi.selectedHorizon = '1y';

  const mapHtml = renderRoadmapMapTab(state, kov, { avgStatLvl: 1 });
  assert.ok(mapHtml.includes('hz-board-badge is-focus'));
  assert.ok(mapHtml.includes('data-action="hz-open-task" data-row="42"'));

  // Cascade move transfers goal 1y -> 6m and rewrites [star:finance:6m:g1] on Board task
  const openedTasks = [];
  const audioMock = { playClick() {}, playSuccess() {} };
  const hdl = createRoadmapHandlers({
    state,
    render: () => {},
    saveCache: () => {},
    syncKovcheg: () => {},
    enqueueAction: () => {},
    showToast: () => {},
    audioFx: audioMock,
    nextTempRow: () => -1,
    openTask: (t) => openedTasks.push(t)
  });

  // Clicking live Board badge opens the task modal directly
  assert.equal(hdl.handleAction('hz-open-task', { dataset: { row: '42', archived: '0' } }), true);
  assert.equal(openedTasks.length, 1);
  assert.equal(openedTasks[0].row, 42);

  // Move g1 from 1y down to 6m
  assert.equal(hdl.handleAction('hz-cascade-goal', { dataset: { stat: 'finance', horizon: '1y', toHorizon: '6m', goalId: 'g1' } }), true);
  assert.equal(state.kovcheg.roadmap.finance['1y'].goals.length, 1);
  assert.equal(state.kovcheg.roadmap.finance['6m'].goals.length, 1);
  assert.equal(state.kovcheg.roadmap.finance['6m'].goals[0].id, 'g1');
  assert.ok(state.tasks[0].notes.includes('[star:finance:6m:g1]'));

  // Inline vision and goal text editing
  hdl.commitInlineVision({ dataset: { stat: 'finance', horizon: '6m' }, value: 'Нова візія 6м' });
  assert.equal(state.kovcheg.roadmap.finance['6m'].vision, 'Нова візія 6м');
  hdl.commitInlineGoal({ dataset: { stat: 'finance', horizon: '6m', goalId: 'g1' }, value: 'Оновлена ціль' });
  assert.equal(state.kovcheg.roadmap.finance['6m'].goals[0].text, 'Оновлена ціль');

  // Filter & collapse controls + stepCascadeHorizon
  assert.equal(hdl.handleAction('hz-filter', { dataset: { filter: 'gaps' } }), true);
  assert.equal(state.kovchegUi.hzFilter, 'gaps');
  assert.equal(hdl.handleAction('hz-toggle-matrix', { dataset: {} }), true);
  assert.equal(state.kovchegUi.hzMatrixCollapsed, true);
  const collapsedHtml = renderRoadmapHorizonsTab(state, state.kovcheg);
  assert.ok(!collapsedHtml.includes('hz-matrix-card'));
  assert.ok(collapsedHtml.includes('Показати матрицю'));

  // Direct moveGoalToHorizon guard on same horizon
  const sameRes = moveGoalToHorizon(state.kovcheg, state.tasks, 'finance', '6m', '6m', 'g1');
  assert.equal(sameRes.ok, false);
});

test('horizons-import: multi-sphere parsing, preset 1m auto-add, merge/replace, XSS & submit flow', () => {
  const sample = `
2. Фінанси і Крипта
10 років
Візія
Мій ліквідний капітал становить $300 000 і працює в диверсифікованих активах.

Кроки

Утримувати 70% капіталу в консервативних активах.

Спрямовувати мінімум 35% доходу в портфель.

### 3. Проєкти і Робота
#### 1 місяць
**Візія:**
Скрипти підсилюють крипту і економлять час у школі.

Кроки
- Автоматизувати 3 рутинні дії в крипті
- Заморозити зайві пет-ідеї
`;
  const parsed = parseHorizonsImportText(sample, 'body');
  assert.equal(parsed.statsCount, 2);
  assert.equal(parsed.horizonsCount, 2);
  assert.equal(parsed.visionsCount, 2);
  assert.equal(parsed.goalsCount, 4);
  assert.equal(parsed.entries[0].stat, 'finance');
  assert.equal(parsed.entries[0].horizon, '10y');
  assert.equal(parsed.entries[1].stat, 'craft');
  assert.equal(parsed.entries[1].horizon, '1m');

  // Single-sphere fallback when no sphere header is provided
  const single = parseHorizonsImportText('6 місяців\nВізія\nСпокійний ритм\nКроки\n- Спати 8 годин', 'energy');
  assert.equal(single.entries[0].stat, 'energy');
  assert.equal(single.entries[0].horizon, '6m');
  assert.equal(single.entries[0].goals[0], 'Спати 8 годин');

  // applyParsedHorizons auto-adds 1m custom preset, merges without duplicates, and supports replaceGoals
  const kov = normalizeKovchegState({});
  kov.roadmap.finance['10y'] = { vision: '', goals: [{ id: 'old', text: 'Існуючий крок', done: false }] };
  const mergeRes = applyParsedHorizons(kov, parsed, { replaceGoals: false });
  assert.equal(mergeRes.addedCustomHorizons, 1);
  assert.equal(kov.roadmap.finance['10y'].goals.length, 3);
  assert.equal(kov.roadmap.craft['1m'].goals.length, 2);
  const dupRes = applyParsedHorizons(kov, parsed, { replaceGoals: false });
  assert.equal(dupRes.addedGoals, 0);
  const replaceRes = applyParsedHorizons(kov, parsed, { replaceGoals: true });
  assert.equal(replaceRes.addedGoals, 4);
  assert.equal(kov.roadmap.finance['10y'].goals.length, 2);
  assert.equal(kov.roadmap.craft['1m'].goals.length, 2);

  // XSS safety in preview HTML
  const xssParsed = {
    statsCount: 1, horizonsCount: 1, visionsCount: 1, goalsCount: 1,
    byStat: { '<script>': { horizons: 1, visions: 1, goals: 1 } }
  };
  const prevHtml = renderImportPreviewHtml(xssParsed);
  assert.ok(prevHtml.includes('&lt;script&gt;'));
  assert.ok(!prevHtml.includes('<script>'));

  // UI handler: toggle import card and submit form
  const state = {
    config: {},
    prefs: { skySoundEnabled: false },
    tasks: [],
    archivedTasks: [],
    kovcheg: normalizeKovchegState({}),
    kovchegUi: { selectedStat: 'body', selectedHorizon: '6m' }
  };
  const hdl = createRoadmapHandlers({
    state,
    render: () => {},
    saveCache: () => {},
    syncKovcheg: () => {},
    enqueueAction: () => {},
    showToast: () => {},
    audioFx: { playClick() {}, playSuccess() {} },
    nextTempRow: () => -1
  });
  assert.equal(hdl.handleAction('hz-toggle-import', { dataset: {} }), true);
  assert.equal(state.kovchegUi.hzImportOpen, true);
  assert.ok(renderRoadmapHorizonsTab(state, state.kovcheg).includes('hz-import-card'));

  let prevented = false;
  const fakeForm = {
    querySelector: (sel) => {
      if (sel === 'textarea[name="importText"]') return { value: sample };
      if (sel === 'input[name="replaceGoals"]') return { checked: false };
      return null;
    }
  };
  assert.equal(hdl.handleSubmit({
    target: { closest: (sel) => (sel === 'form[data-rm-form="import-horizons"]' ? fakeForm : null) },
    preventDefault: () => { prevented = true; }
  }), true);
  assert.equal(prevented, true);
  assert.equal(state.kovchegUi.hzImportOpen, false);
  assert.equal(state.kovcheg.roadmap.finance['10y'].goals.length, 2);
  assert.equal(state.kovcheg.roadmap.craft['1m'].goals.length, 2);
});
