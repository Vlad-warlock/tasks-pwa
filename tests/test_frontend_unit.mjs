import test from 'node:test';
import assert from 'node:assert/strict';

import {
  escapeHtml, safeUrl, safeSheetUrl, safeApiUrl, renderRichText,
  normalizeStatus, shiftDateStr, isTaskOverdue, getDeadlineInfo,
  reconcileClientDoneStatus, sortColumnTasks, getTodayLocal
} from '../js/utils.js';
import {
  parseTaskMeta, serializeTaskMeta, toggleChecklistItemInRaw,
  formatRepeatBadge, extractTags, doesRepeatOccurOnDate
} from '../js/notes-meta.js';
import { parseQuickTaskInput } from '../js/quick-parser.js';
import {
  createDefaultJournal, normalizeJournal, toggleHabitForDate,
  computeHabitStreak, computeBestHabitStreak, computeJournalStats,
  toggleHabitActive, removeCustomHabit
} from '../js/journal-store.js';
import {
  createDefaultRules, normalizeRules, upsertRule, deleteRule,
  cycleRuleStatus, syncRulesToJournalHabits
} from '../js/rules-store.js';
import {
  normalizePlanningState, extractPlanContent, setPlanStepDone,
  filterPlanningItems
} from '../js/planning-store.js';
import { renderSphereBalanceCard, renderUpcomingDeadlinesCard } from '../js/day-feed.js';
import { renderHabitMatrix, renderJournalHistory } from '../js/day-diary.js';
import { clampTooltipPosition, buildPerkTooltipHtml } from '../js/sky-tree-ui.js';
import {
  KOVCHEG_STATS, normalizeKovchegState, mergeKovchegState, getArkOverview
} from '../js/kovcheg-store.js';
import {
  renderRoadmapMapTab, renderRoadmapHorizonsTab, getAllRoadmapHorizons, getRoadmapStats, createRoadmapHandlers
} from '../js/roadmap-view.js';
import { CONSTELLATIONS, getHorizonStarStatus } from '../js/constellation-map.js';
import { computeSafeSkyMetrics } from '../js/skyrim-sky.js';

test('utils.js: XSS escaping and URL allowlists', () => {
  assert.equal(
    escapeHtml(`<script>alert("1")</script> & 'x'`),
    '&lt;script&gt;alert(&quot;1&quot;)&lt;/script&gt; &amp; &#39;x&#39;'
  );
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');

  assert.equal(safeUrl('javascript:alert(1)'), '');
  assert.equal(safeUrl('vbscript:msgbox(1)'), '');
  assert.equal(safeUrl('data:text/html,<script>alert(1)</script>'), '');
  assert.equal(safeUrl('https://example.com/a?b=1'), 'https://example.com/a?b=1');

  assert.equal(safeSheetUrl('https://evil.com/spreadsheets/d/1'), '');
  assert.equal(safeSheetUrl('http://docs.google.com/spreadsheets/d/1'), '');
  assert.equal(safeSheetUrl('https://docs.google.com/spreadsheets/d/1/edit'), 'https://docs.google.com/spreadsheets/d/1/edit');

  assert.equal(safeApiUrl('https://evil.com/exec'), '');
  assert.equal(safeApiUrl('https://script.google.com/macros/s/abc/exec'), 'https://script.google.com/macros/s/abc/exec');
  assert.equal(safeApiUrl('http://127.0.0.1:8080/mock-gas'), 'http://127.0.0.1:8080/mock-gas');

  const rich = renderRichText('Див. https://example.com/path. і <img onerror="alert(1)"> #bybit');
  assert.ok(rich.includes('<a class="note-link" href="https://example.com/path" target="_blank" rel="noopener noreferrer">'));
  assert.ok(rich.includes('&lt;img onerror=&quot;alert(1)&quot;&gt;'));
  assert.ok(!rich.includes('<img'));
  assert.ok(rich.includes('data-tag="#bybit"'));
});

test('utils.js: status normalization, dates, deadlines, sorting', () => {
  assert.equal(normalizeStatus('Беклог'), 'Sort');
  assert.equal(normalizeStatus('Цей тиждень'), 'Mid');
  assert.equal(normalizeStatus('В роботі'), 'Фокус');
  assert.equal(normalizeStatus('Неіснуючий', 'Short'), 'Short');

  assert.equal(shiftDateStr('2026-01-31', 1), '2026-02-01');
  assert.equal(shiftDateStr('2026-03-01', -1), '2026-02-28');

  const now = { date: '2026-12-27', time: '14:00', ts: new Date(2026, 11, 27, 14, 0).getTime() };
  assert.equal(isTaskOverdue({ done: false, deadline: '2026-12-26', time: '' }, now), true);
  assert.equal(isTaskOverdue({ done: false, deadline: '2026-12-27', time: '13:59' }, now), true);
  assert.equal(isTaskOverdue({ done: true, deadline: '2026-12-26', time: '10:00' }, now), false);

  const todayInfo = getDeadlineInfo({ done: false, deadline: '2026-12-27', time: '18:00' }, now);
  assert.equal(todayInfo.isToday, true);
  assert.equal(todayInfo.urgent, true);
  assert.equal(todayInfo.countdown, '4г');

  assert.deepEqual(reconcileClientDoneStatus(true, 'Sort', false, 'Sort', 'done'), { done: true, status: 'Готово' });
  assert.deepEqual(reconcileClientDoneStatus(false, 'Готово', true, 'Готово', 'done'), { done: false, status: 'Фокус' });

  const tasks = [
    { row: 2, task: 'Б', priority: 'Низький', deadline: '2026-12-29', time: '', notes: '' },
    { row: 3, task: 'А', priority: 'Високий', deadline: '2026-12-30', time: '', notes: '[pin]' },
    { row: 4, task: 'В', priority: 'Середній', deadline: '2026-12-28', time: '', notes: '[pos:1]' }
  ];
  const sorted = sortColumnTasks(tasks, 'Фокус', (t) => parseTaskMeta(t.notes), 'default');
  assert.deepEqual(sorted.map((t) => t.row), [3, 4, 2]);

  const byTitle = sortColumnTasks(tasks, 'Фокус', null, 'title_asc');
  assert.deepEqual(byTitle.map((t) => t.task), ['А', 'Б', 'В']);

  assert.match(getTodayLocal().date, /^\d{4}-\d{2}-\d{2}$/);
});

test('notes-meta.js: parse, serialize roundtrip, tags, checklist toggle, repeat badge', () => {
  const raw = 'Основний текст #work\n#extra\n- [ ] Крок 1\n- [x] Крок 2\n[pin] [pos:3] [repeat:weekly:1,3,5]';
  const parsed = parseTaskMeta(raw);
  assert.equal(parsed.cleanNotes, 'Основний текст #work');
  assert.equal(parsed.pinned, true);
  assert.equal(parsed.pos, 3);
  assert.deepEqual(parsed.repeat, { type: 'weekly', value: '1,3,5' });
  assert.deepEqual(parsed.tags, ['#work', '#extra']);
  assert.equal(parsed.checklist.length, 2);
  assert.equal(parsed.checklist[1].done, true);

  const reserialized = serializeTaskMeta(parsed);
  const reparsed = parseTaskMeta(reserialized);
  assert.deepEqual(reparsed.checklist, parsed.checklist);
  assert.equal(reparsed.pinned, true);
  assert.equal(reparsed.pos, 3);
  assert.deepEqual(reparsed.repeat, { type: 'weekly', value: '1,3,5' });

  const toggled = toggleChecklistItemInRaw(reserialized, 0);
  assert.equal(parseTaskMeta(toggled).checklist[0].done, true);

  assert.equal(formatRepeatBadge({ type: 'weekly', value: '1,3,5' }), 'щотижня: Пн,Ср,Пт');
  assert.equal(formatRepeatBadge({ type: 'daily' }), 'щодня');
  assert.equal(formatRepeatBadge({ type: 'every_n', value: '4' }), 'кожні 4 дн');
  assert.deepEqual(extractTags('#a #A #b/c'), ['#a', '#b/c']);

  // Calendar repeat projection (future dates strictly after baseDeadline)
  assert.equal(doesRepeatOccurOnDate('2026-12-27', { type: 'daily', value: '' }, '2026-12-27'), false);
  assert.equal(doesRepeatOccurOnDate('2026-12-27', { type: 'daily', value: '' }, '2026-12-28'), true);
  assert.equal(doesRepeatOccurOnDate('2026-12-27', { type: 'weekly', value: '1,3,5' }, '2026-12-28'), true);
  assert.equal(doesRepeatOccurOnDate('2026-12-27', { type: 'weekly', value: '1,3,5' }, '2026-12-29'), false);
  assert.equal(doesRepeatOccurOnDate('2026-12-27', { type: 'every_n', value: '3' }, '2026-12-30'), true);
  assert.equal(doesRepeatOccurOnDate('2026-12-27', { type: 'every_n', value: '3' }, '2026-12-29'), false);
  assert.equal(doesRepeatOccurOnDate('2027-01-31', { type: 'monthly', value: '31' }, '2027-02-28'), true);
});

test('quick-parser.js: natural dates, time, priority, sphere, tags, edge inputs', () => {
  const base = '2026-12-27'; // Sunday
  const r1 = parseQuickTaskInput('Купити BTC завтра о 18:30 !в #bybit', base);
  assert.equal(r1.task, 'Купити BTC');
  assert.equal(r1.deadline, '2026-12-28');
  assert.equal(r1.time, '18:30');
  assert.equal(r1.priority, 'Високий');
  assert.equal(r1.sphere, 'Крипта');
  assert.deepEqual(r1.tags, ['#bybit']);

  const r2 = parseQuickTaskInput('Пробіжка 9:05 !low @життя', base);
  assert.equal(r2.deadline, base);
  assert.equal(r2.time, '09:05');
  assert.equal(r2.priority, 'Низький');
  assert.equal(r2.sphere, 'Життя');

  const r3 = parseQuickTaskInput('Конспект python 15.05.2027', base);
  assert.equal(r3.deadline, '2027-05-15');
  assert.equal(r3.sphere, 'Навчання');

  const r4 = parseQuickTaskInput('Зустріч у пн', base);
  assert.equal(r4.deadline, '2026-12-28');

  const empty = parseQuickTaskInput('   ', base);
  assert.equal(empty.task, '');
  assert.equal(empty.hasTokens, false);

  const badDate = parseQuickTaskInput('Тест 99.99', base);
  assert.equal(badDate.deadline, '');
});

test('journal-store.js: normalization, streaks, stats and last-habit guardrails', () => {
  const j = normalizeJournal({
    habits: [{ id: 'h1', name: 'Спорт', active: true }, { id: 'h2', name: 'Читання', active: true }],
    entries: {
      '2026-12-25': { rating: 8, doneHabits: ['h1'] },
      '2026-12-26': { rating: 99, doneHabits: ['h1', 'h2'] }, // invalid rating >10 -> null
      'bad-date': { rating: 5, doneHabits: ['h1'] }
    }
  });
  assert.equal(j.entries['bad-date'], undefined);
  assert.equal(j.entries['2026-12-26'].rating, null);

  assert.equal(computeHabitStreak(j.entries, 'h1', '2026-12-27'), 2); // active via yesterday
  toggleHabitForDate(j, '2026-12-27', 'h1');
  assert.equal(computeHabitStreak(j.entries, 'h1', '2026-12-27'), 3);
  assert.equal(computeBestHabitStreak(j), 3);

  const stats = computeJournalStats(j, '2026-12-27', '14');
  assert.equal(stats.points.length, 14);
  assert.equal(stats.avgRating, '8.0');
  assert.ok(stats.habitPct > 0);

  // Cannot deactivate or delete the last remaining active habit
  const single = createDefaultJournal();
  single.habits = [{ id: 'only', name: 'Єдина', active: true }];
  assert.equal(toggleHabitActive(single, 'only'), false);
  assert.equal(removeCustomHabit(single, 'only'), false);
});

test('rules-store.js & planning-store.js: CRUD, sync habits, step extraction & filters', () => {
  const rules = createDefaultRules();
  const added = upsertRule(rules, { title: 'Читати 20 хв', category: 'Навчання', type: 'Звичка', time: '8:05', remind: true });
  assert.equal(added.time, '08:05');
  assert.equal(added.remind, true);

  assert.equal(cycleRuleStatus(rules, added.id).status, 'База');

  const journal = createDefaultJournal();
  assert.equal(syncRulesToJournalHabits(rules, journal), true);
  assert.ok(journal.habits.some((h) => h.name === 'Читати 20 хв' && h.active === true));

  assert.equal(deleteRule(rules, added.id), true);
  assert.equal(deleteRule(rules, 'missing'), false);

  const rawPlan = 'Ідея запуску\n\n## Кроки\n- [ ] Прототип ⏫ [Short]\n- [x] Ресерч 🔽';
  const extracted = extractPlanContent(rawPlan);
  assert.equal(extracted.prose, 'Ідея запуску');
  assert.equal(extracted.steps.length, 2);
  assert.equal(extracted.steps[0].suggestedPriority, 'Високий');
  assert.equal(extracted.steps[0].suggestedStatus, 'Short');
  assert.equal(extracted.steps[1].done, true);
  assert.equal(extracted.steps[1].suggestedPriority, 'Низький');

  const toggledBody = setPlanStepDone(rawPlan, extracted.steps[0].lineIndex, true);
  assert.equal(extractPlanContent(toggledBody).steps[0].done, true);

  const planState = normalizePlanningState({
    items: [
      { id: '1', title: 'Бот', stage: 'idea', sphere: 'Крипта', tags: ['btc'] },
      { id: '2', title: 'Архівна', stage: 'archived', sphere: 'Життя' }
    ]
  });
  assert.equal(filterPlanningItems(planState.items, { stage: 'active', sphere: 'Усі', query: '' }).length, 1);
  assert.equal(filterPlanningItems(planState.items, { stage: 'all', sphere: 'Усі', query: 'архів' }).length, 1);
});

test('day-feed.js: sphere balance glass orbs, badges, embedded quick note & XSS safety', () => {
  const now = { date: '2026-12-27', time: '15:00' };
  const tasks = [
    ...Array.from({ length: 16 }, (_, i) => ({ row: i + 2, sphere: 'Крипта', done: false, deadline: '' })),
    { row: 20, sphere: 'Навчання', done: true, deadline: '' },
    { row: 21, sphere: 'Навчання', done: false, deadline: '' },
    { row: 22, sphere: 'Навчання', done: false, deadline: '' },
    { row: 23, sphere: 'Навчання', done: false, deadline: '' }
  ];

  const html = renderSphereBalanceCard({ tasks }, now, {
    entry: { note: 'Перший рядок\n<script>alert(1)</script> рішення' },
    dateStr: '2026-12-27'
  });

  assert.equal((html.match(/<svg class="sb-orb-svg"/g) || []).length, 3);
  assert.ok(html.includes('<animateTransform'));
  assert.ok(html.includes('16 <small>акт.</small>'));
  assert.ok(html.includes('0/16'));
  assert.ok(html.includes('0%'));
  assert.ok(html.includes('3 <small>акт.</small>'));
  assert.ok(html.includes('1/4'));
  assert.ok(html.includes('25%'));
  assert.ok(html.includes('Порожньо'));
  assert.ok(html.includes('1 без прогресу'));
  assert.ok(html.includes('class="day-quick-note-form" data-date="2026-12-27"'));
  assert.ok(html.includes('Останній запис: &lt;script&gt;alert(1)&lt;/script&gt; рішення'));
  assert.ok(!html.includes('<script>alert(1)</script>'));

  const overdueHtml = renderSphereBalanceCard({
    tasks: [{ row: 2, sphere: 'Крипта', done: false, deadline: '2026-12-26' }]
  }, now);
  assert.ok(overdueHtml.includes('1 простр.'));
  assert.ok(overdueHtml.includes('class="sb-head-badge is-danger"'));

  const emptyHtml = renderSphereBalanceCard({ tasks: [] }, now, { entry: { note: '' }, dateStr: '2026-12-27' });
  assert.equal((emptyHtml.match(/<svg class="sb-orb-svg"/g) || []).length, 3);
  assert.ok(emptyHtml.includes('Рівно'));
  assert.ok(emptyHtml.includes('class="day-quick-note-form"'));
});

test('day-feed.js: deadlines 2-column board, priority, checklist pill, reschedule & expand limit', () => {
  const now = { date: '2026-12-27', time: '15:00' };
  const tasks = [
    { row: 2, sphere: 'Крипта', task: 'Прострочена', priority: 'Високий', deadline: '2026-12-26', time: '', notes: '- [x] крок 1\n- [ ] крок 2', done: false },
    ...Array.from({ length: 6 }, (_, i) => ({
      row: 10 + i, sphere: 'Навчання', task: `Сьогодні ${i + 1}`, priority: 'Середній', deadline: '2026-12-27', time: '18:00', notes: '', done: false
    })),
    { row: 30, sphere: 'Життя', task: 'Завтра задача', priority: 'Низький', deadline: '2026-12-28', time: '', notes: '', done: false }
  ];

  const html = renderUpcomingDeadlinesCard({ tasks, dayDeadlinesExpanded: false }, '2026-12-27', now);
  assert.ok(html.includes('class="dl-board"'));
  assert.ok(html.includes('Сьогодні · 27 нд'));
  assert.ok(html.includes('<div class="dl-group-label is-today">Сьогодні</div>'));
  assert.ok(html.includes('Завтра · 28 пн'));
  assert.ok(!html.includes('Завтра та далі'));
  assert.ok(!html.includes('<div class="dl-group-label ">Завтра · 28 пн</div>'));
  assert.ok(html.includes('class="dl-prio-high"'));
  assert.ok(html.includes('class="dl-check-pill" title="Чекліст">1/2</span>'));
  assert.ok(html.includes('title="Перенести на сьогодні">Сьогодні</button>'));
  assert.ok(html.includes('title="Перенести на +1 день">+1д</button>'));
  assert.ok(html.includes('Усі 8'));
  assert.ok(!html.includes('Сьогодні 6')); // 1 overdue + 5 today = 6 shown

  const expandedHtml = renderUpcomingDeadlinesCard({ tasks, dayDeadlinesExpanded: true }, '2026-12-27', now);
  assert.ok(expandedHtml.includes('Сьогодні 6'));
  assert.ok(expandedHtml.includes('Згорнути'));

  // Today-only (no overdue): header appears once, no duplicate group label
  const todayOnlyHtml = renderUpcomingDeadlinesCard({
    tasks: [{ row: 40, sphere: 'Крипта', task: 'Тільки сьогодні', deadline: '2026-12-27', done: false }],
    dayDeadlinesExpanded: false
  }, '2026-12-27', now);
  assert.equal((todayOnlyHtml.match(/Сьогодні · 27 нд/g) || []).length, 1);
  assert.ok(!todayOnlyHtml.includes('class="dl-group-label'));

  // Multi-day later: header shows 'Завтра та далі' + both date sub-labels
  const multiLaterHtml = renderUpcomingDeadlinesCard({
    tasks: [
      { row: 50, sphere: 'Крипта', task: 'Завтра', deadline: '2026-12-28', done: false },
      { row: 51, sphere: 'Життя', task: 'Післязавтра', deadline: '2026-12-30', done: false }
    ],
    dayDeadlinesExpanded: false
  }, '2026-12-27', now);
  assert.ok(multiLaterHtml.includes('Завтра та далі'));
  assert.ok(multiLaterHtml.includes('<div class="dl-group-label ">Завтра · 28 пн</div>'));
  assert.ok(multiLaterHtml.includes('30 гру, ср'));
});

test('day-diary.js: habit matrix monthly pct & 2-col journal history with tone, limit & XSS', () => {
  const journal = {
    habits: [{ id: 'h1', name: 'Спорт', active: true }],
    entries: {
      '2026-12-01': { date: '2026-12-01', rating: 9, doneHabits: ['h1'], note: '<img src=x onerror=alert(1)>' },
      '2026-12-02': { date: '2026-12-02', rating: 6, doneHabits: ['h1'] },
      '2026-12-03': { date: '2026-12-03', rating: 3, doneHabits: [] },
      '2026-12-04': { date: '2026-12-04', rating: 8, doneHabits: ['h1'] },
      '2026-12-05': { date: '2026-12-05', rating: 7, doneHabits: [] },
      '2026-12-06': { date: '2026-12-06', rating: 5, doneHabits: ['h1'] },
      '2026-12-07': { date: '2026-12-07', rating: 10, doneHabits: ['h1'] }
    }
  };

  const matrixHtml = renderHabitMatrix(journal, '2026-12-10', '2026-12-10', true);
  assert.ok(matrixHtml.includes('class="hm-habit-pct">50%</span>')); // 5/10 days elapsed

  const collapsedHist = renderJournalHistory(journal, '2026-12-07', '2026-12-10', true, false);
  assert.equal((collapsedHist.match(/class="history-item/g) || []).length, 6);
  assert.ok(collapsedHist.includes('data-tone="high"'));
  assert.ok(collapsedHist.includes('data-tone="mid"'));
  assert.ok(collapsedHist.includes('data-tone="low"'));
  assert.ok(collapsedHist.includes('Показати всі 7'));

  const expandedHist = renderJournalHistory(journal, '2026-12-07', '2026-12-10', true, true);
  assert.equal((expandedHist.match(/class="history-item/g) || []).length, 7);
  assert.ok(expandedHist.includes('Згорнути'));
  assert.ok(expandedHist.includes('&lt;img src=x onerror=alert(1)&gt;'));
  assert.ok(!expandedHist.includes('<img src=x'));
});

test('kovcheg-store, constellation-map & roadmap-view: 8 constellations, zoom, custom horizons & XSS', () => {
  assert.equal(KOVCHEG_STATS.length, 8);
  const names = KOVCHEG_STATS.map((s) => s.name);
  assert.deepEqual(names, [
    'Тіло', 'Фінанси і Крипта', 'Проєкти і Робота', 'Навчання',
    'Дисципліна', 'Стосунки', 'Побут', 'Енергія і Відпочинок'
  ]);
  for (const st of KOVCHEG_STATS) {
    const cst = CONSTELLATIONS[st.key];
    assert.ok(cst?.stars?.length >= 14, `missing mythic 14+ star constellation for ${st.key}`);
    assert.ok(cst?.stars[0]?.length === 3, `missing 3D coordinates for ${st.key}`);
    assert.ok(cst?.silhouette?.length >= 1, `missing silhouette for ${st.key}`);
    assert.ok(cst?.silhouetteFill?.length >= 1, `missing silhouetteFill for ${st.key}`);
    for (let i = 0; i < 4; i++) {
      assert.ok(cst.stars[i][1] > cst.stars[i + 1][1], `horizon stars must ascend bottom-to-top for ${st.key} at ${i}`);
    }
  }

  const localKov = normalizeKovchegState({
    updatedAt: 100,
    roadmap: {
      _horizons: [{ id: '3y', label: '3 роки', short: '3 р.', star: '3р', col: 'Long' }],
      finance: {
        '6m': {
          vision: '<script>alert(1)</script> Портфель x2',
          goals: [{ id: 'g1', text: '<img src=x onerror=alert(2)> Ребаланс', done: false }]
        },
        '3y': {
          vision: 'Пасивний дохід',
          goals: [{ id: 'g2', text: 'Портфель ETF', done: true }]
        }
      }
    }
  });
  const remoteWithoutRoadmap = normalizeKovchegState({ updatedAt: 200, stats: { finance: { xp: 250 } } });
  const merged = mergeKovchegState(localKov, remoteWithoutRoadmap);
  assert.equal(merged.stats.finance.xp, 250);
  assert.equal(merged.roadmap.finance['6m'].goals[0].id, 'g1');
  assert.equal(merged.roadmap.finance['3y'].goals[0].id, 'g2');

  const allHorizons = getAllRoadmapHorizons(merged.roadmap);
  assert.equal(allHorizons.length, 5);
  assert.equal(getRoadmapStats(merged.roadmap).totalHorizons, 40);

  const ark = getArkOverview(merged);
  const mapHtml = renderRoadmapMapTab({ kovchegUi: { selectedStat: 'finance', selectedHorizon: '6m' } }, merged, ark);
  assert.ok(mapHtml.includes('id="skyrimSkyCanvas"'));
  assert.ok(mapHtml.includes('Сузірʼя Золотого Дракона'));
  assert.ok(mapHtml.includes('data-action="rm-toggle-sky-fs"'));
  assert.ok(mapHtml.includes('data-action="rm-sky-reset"'));
  assert.ok(!mapHtml.includes('data-action="rm-sky-mode"'), 'unified sky mode has no separate mode tabs');
  assert.ok(mapHtml.includes('data-action="rm-step-sphere"'));
  assert.ok(mapHtml.includes('class="sky-star-pill is-active"'));
  assert.ok(mapHtml.includes('data-action="rm-toggle-inspector"'));
  assert.ok(mapHtml.includes('data-action="rm-promote-goal"'));
  assert.ok(mapHtml.includes('data-action="rm-ai-decompose"'));
  assert.ok(mapHtml.includes('data-action="rm-toggle-horizon-picker"'));
  assert.ok(mapHtml.includes('3 р.'));
  assert.ok(mapHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!mapHtml.includes('<script>alert(1)'));
  assert.ok(!mapHtml.includes('<img src=x'));

  const collapsedHtml = renderRoadmapMapTab({ kovchegUi: { selectedStat: 'finance', selectedHorizon: '6m', inspectorCollapsed: true } }, merged, ark);
  assert.ok(collapsedHtml.includes('is-collapsed'));
  assert.ok(collapsedHtml.includes('« Відкрити план'));
  assert.ok(collapsedHtml.includes('data-action="rm-step-sphere"'));
  assert.ok(collapsedHtml.includes('class="sky-star-pill is-active"'));
  assert.ok(!collapsedHtml.includes('class="kov-card rm-inspector sky-inspector"'));

  const horHtml = renderRoadmapHorizonsTab({ kovchegUi: { selectedStat: 'finance', selectedHorizon: '3y' }, tasks: [] }, merged);
  assert.ok(horHtml.includes('6 міс'));
  assert.ok(horHtml.includes('3 р.'));
  assert.ok(horHtml.includes('10 р.'));
  assert.equal((horHtml.match(/class="hz-mrow/g) || []).length, 8);
  assert.equal((horHtml.match(/data-hz-col="/g) || []).length, 5);

  // Handler regression: strict class-bound audioFx + inspector toggle + star flight + panorama collapse
  let renders = 0;
  const strictAudio = new (class {
    constructor() { this.clicks = 0; this.ok = 0; }
    playClick() { this.clicks++; }
    playSuccess() { this.ok++; }
  })();
  const stMock = {
    config: {}, prefs: { soundEnabled: false }, tasks: [],
    kovcheg: normalizeKovchegState(merged),
    kovchegUi: { selectedStat: 'finance', selectedHorizon: '6m', skyMode: 'panorama', inspectorCollapsed: true, horizonPickerOpen: false }
  };
  const hdl = createRoadmapHandlers({
    state: stMock, render: () => { renders++; }, saveCache: () => {}, syncKovcheg: () => {},
    enqueueAction: () => {}, showToast: () => {}, audioFx: strictAudio, nextTempRow: () => -1
  });
  assert.equal(hdl.handleAction('rm-toggle-inspector', { dataset: {} }), true);
  assert.equal(stMock.kovchegUi.inspectorCollapsed, false);
  assert.equal(stMock.kovchegUi.inspectorJustOpened, true);
  assert.equal(strictAudio.clicks, 1);
  assert.equal(hdl.handleAction('rm-toggle-sky-sound', { dataset: {} }), true);
  assert.equal(stMock.prefs.skySoundEnabled, true);
  assert.equal(hdl.handleAction('rm-toggle-sky-sound', { dataset: {} }), true);
  assert.equal(stMock.prefs.skySoundEnabled, false);
  assert.equal(hdl.handleAction('rm-step-horizon', { dataset: { dir: '1' } }), true);
  assert.equal(stMock.kovchegUi.selectedHorizon, '1y');
  assert.equal(hdl.handleAction('rm-sky-reset', { dataset: {} }), true);
  assert.ok(renders >= 5);
});

test('constellation-map & skyrim-sky: 4 star states, safe-area HUD clearance & sound button', () => {
  const emptySt = getHorizonStarStatus({ vision: '', goals: [] });
  assert.equal(emptySt.state, 'empty');
  assert.equal(emptySt.filled, false);
  assert.equal(emptySt.inProgress, false);

  const plannedSt = getHorizonStarStatus({ vision: 'Портфель', goals: [{ id: '1', text: 'Крок', done: false }] });
  assert.equal(plannedSt.state, 'planned');
  assert.equal(plannedSt.filled, true);
  assert.equal(plannedSt.inProgress, false);

  const progSt = getHorizonStarStatus({ vision: '', goals: [{ id: '1', text: 'А', done: true }, { id: '2', text: 'Б', done: false }] });
  assert.equal(progSt.state, 'planned');
  assert.equal(progSt.inProgress, true);

  const doneSt = getHorizonStarStatus({ vision: '', goals: [{ id: '1', text: 'А', done: true }] });
  assert.equal(doneSt.state, 'completed');
  assert.equal(doneSt.completed, true);

  for (const [w, h, hudH] of [[1280, 620, 154], [1024, 540, 154], [375, 430, 108]]) {
    const m = computeSafeSkyMetrics(w, h, hudH);
    const lowestStarY = m.baseCy + 0.96 * m.baseArcScale;
    assert.ok(lowestStarY < h - m.safeBottom, `bottom star (${lowestStarY}) overlaps HUD (${h - m.safeBottom}) at ${w}x${h}`);
    const tip = clampTooltipPosition(w - 10, h - 10, w, h, 248, 148, hudH);
    assert.ok(tip.x >= 12 && tip.x + 248 <= w - 12 || w < 272);
    assert.ok(tip.y >= 58 && tip.y + 148 <= h - hudH - 10);
  }
  const kovTip = normalizeKovchegState({ roadmap: { finance: { '6m': { vision: 'Капітал <b>100k</b>', goals: [{ id: 'g1', text: '<img onerror=alert(1)>', done: false, sentToBoard: false }] } } } });
  const hTip = buildPerkTooltipHtml({ kov: kovTip, horizons: [{ id: '6m', label: '6 місяців', short: '6 міс' }], selectedStat: 'finance', selectedHorizon: '6m', selectedGoalId: '' });
  assert.ok(hTip.includes('&lt;b&gt;100k&lt;/b&gt;') && !hTip.includes('<b>100k</b>') && hTip.includes('rm-open-inspector') && hTip.includes('data-rm-form="add-goal"'));
  const gTip = buildPerkTooltipHtml({ kov: kovTip, horizons: [{ id: '6m', label: '6 місяців', short: '6 міс' }], selectedStat: 'finance', selectedHorizon: '6m', selectedGoalId: 'g1' });
  assert.ok(gTip.includes('&lt;img onerror=alert(1)&gt;') && !gTip.includes('<img') && gTip.includes('rm-toggle-goal') && gTip.includes('rm-promote-goal'));
});
