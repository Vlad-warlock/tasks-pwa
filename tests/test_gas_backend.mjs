import test from 'node:test';
import assert from 'node:assert/strict';
import { createGasEnv, postJson } from './gas_harness.mjs';

const PIN = 'test-pin-1234';

test('GAS protocol & auth: doGet rejected, bad JSON rejected, missing PIN rejected', () => {
  const envNoPin = createGasEnv({ pin: '' });
  const getRes = JSON.parse(envNoPin.sandbox.doGet().getContent());
  assert.equal(getRes.ok, false);
  assert.match(getRes.error, /POST/);

  const badJson = postJson(envNoPin, '{broken-json');
  assert.equal(badJson.ok, false);

  const noPinRes = postJson(envNoPin, { action: 'list', pin: '1234' });
  assert.equal(noPinRes.ok, false);
  assert.match(noPinRes.error, /SECRET_PIN/);
});

test('GAS auth: wrong PIN triggers rate limit after 10 failures and valid PIN resets counter', () => {
  const env = createGasEnv({ pin: PIN });
  for (let i = 0; i < 10; i++) {
    const res = postJson(env, { action: 'list', pin: 'wrong' });
    assert.equal(res.ok, false);
    assert.equal(res.error, 'Unauthorized');
  }
  const locked = postJson(env, { action: 'list', pin: PIN });
  assert.equal(locked.ok, false);
  assert.match(locked.error, /Забагато невдалих спроб/);

  // Simulate cache expiry -> valid PIN succeeds and clears counter
  env.cacheMap.clear();
  assert.equal(postJson(env, { action: 'list', pin: 'wrong' }).ok, false);
  assert.equal(env.cacheMap.get('AUTH_FAIL_COUNT'), '1');
  const okRes = postJson(env, { action: 'list', pin: PIN });
  assert.equal(okRes.ok, true);
  assert.equal(env.cacheMap.has('AUTH_FAIL_COUNT'), false);
});

test('GAS CRUD: create, list, update, delete, archiveDone, syncCalendar', () => {
  const env = createGasEnv({ pin: PIN });

  const created = postJson(env, {
    action: 'create',
    pin: PIN,
    sphere: 'Крипта',
    task: 'Перевірити ліміти Bybit',
    status: 'Фокус',
    priority: 'Високий',
    deadline: '2026-12-30',
    time: '14:30',
    notes: 'Деталі #bybit\n- [ ] Крок 1'
  });
  assert.equal(created.ok, true);
  assert.equal(created.row, 2);
  assert.equal(created.tasks.length, 1);
  assert.equal(created.tasks[0].task, 'Перевірити ліміти Bybit');
  assert.equal(created.tasks[0].status, 'Фокус');
  assert.equal(created.tasks[0].deadline, '2026-12-30');
  assert.equal(created.tasks[0].time, '14:30');
  assert.equal(created.tasks[0].done, false);

  const syncedCal = postJson(env, {
    action: 'syncCalendar',
    pin: PIN,
    row: 2,
    expectedTask: 'Перевірити ліміти Bybit'
  });
  assert.equal(syncedCal.ok, true);
  assert.equal(syncedCal.synced, 1);
  assert.equal(env.calendarEvents.length, 1);
  assert.equal(syncedCal.tasks[0].inCalendar, true);

  const updated = postJson(env, {
    action: 'update',
    pin: PIN,
    row: 2,
    expectedTask: 'Перевірити ліміти Bybit',
    done: true,
    task: 'Перевірено Bybit'
  });
  assert.equal(updated.ok, true);
  assert.equal(updated.tasks[0].done, true);
  assert.equal(updated.tasks[0].status, 'Готово');

  const archived = postJson(env, { action: 'archiveDone', pin: PIN });
  assert.equal(archived.ok, true);
  assert.equal(archived.archived, 1);
  assert.equal(archived.tasks.length, 0);
  assert.equal(archived.archivedTasks.length, 1);
  assert.equal(archived.archivedTasks[0].task, 'Перевірено Bybit');

  // Create and delete task, verify MIN_TEMPLATE_ROWS preserved
  const c2 = postJson(env, { action: 'create', pin: PIN, task: 'Тимчасова задача' });
  assert.equal(c2.ok, true);
  const del = postJson(env, { action: 'delete', pin: PIN, row: c2.row, expectedTask: 'Тимчасова задача' });
  assert.equal(del.ok, true);
  assert.equal(del.tasks.length, 0);
  assert.ok(env.ss.getSheetByName('Задачі').getMaxRows() >= 101);
});

test('GAS validation & edge cases: empty title, bad rows, expectedTask mismatch, legacy statuses', () => {
  const env = createGasEnv({ pin: PIN });

  assert.equal(postJson(env, { action: 'create', pin: PIN, task: '   ' }).ok, false);
  assert.equal(postJson(env, { action: 'create', pin: PIN, task: 'Без дати', addToCalendar: true }).ok, false);
  assert.equal(postJson(env, { action: 'unknownAction', pin: PIN }).ok, false);

  const legacy = postJson(env, {
    action: 'create',
    pin: PIN,
    task: 'Легасі статус',
    status: 'Цей тиждень',
    sphere: 'Невідома',
    priority: 'Ультра'
  });
  assert.equal(legacy.ok, true);
  assert.equal(legacy.tasks[0].status, 'Mid');
  assert.equal(legacy.tasks[0].sphere, 'Життя');
  assert.equal(legacy.tasks[0].priority, 'Середній');

  // Invalid row indices
  for (const badRow of [0, -1, 1, 999, 'abc']) {
    const res = postJson(env, { action: 'delete', pin: PIN, row: badRow });
    assert.equal(res.ok, false);
  }

  // Empty title on update rejected
  const emptyUpd = postJson(env, { action: 'update', pin: PIN, row: 2, expectedTask: 'Легасі статус', task: '' });
  assert.equal(emptyUpd.ok, false);

  // Concurrency mismatch returns error + server tasks snapshot
  const mismatch = postJson(env, { action: 'update', pin: PIN, row: 2, expectedTask: 'Інша назва', done: true });
  assert.equal(mismatch.ok, false);
  assert.match(mismatch.error, /змінився/);
  assert.equal(mismatch.tasks.length, 1);

  // Very long title/notes
  const longText = 'А'.repeat(5000);
  const longRes = postJson(env, { action: 'create', pin: PIN, task: longText, notes: longText });
  assert.equal(longRes.ok, true);
  assert.equal(longRes.tasks[1].task.length, 5000);
});

test('GAS repeat spawning: completing repeat task spawns next occurrence with reset checklist', () => {
  const env = createGasEnv({ pin: PIN });
  const c1 = postJson(env, {
    action: 'create',
    pin: PIN,
    task: 'Щоденний огляд',
    status: 'Фокус',
    deadline: '2099-01-10',
    notes: 'Кроки\n- [x] Пункт 1\n[repeat:every_n:3]'
  });
  assert.equal(c1.ok, true);

  const doneRes = postJson(env, {
    action: 'update',
    pin: PIN,
    row: c1.row,
    expectedTask: 'Щоденний огляд',
    done: true
  });
  assert.equal(doneRes.ok, true);
  assert.equal(doneRes.spawnedDate, '2099-01-13');
  assert.equal(doneRes.tasks.length, 2);
  const spawned = doneRes.tasks.find((t) => !t.done);
  assert.ok(spawned);
  assert.equal(spawned.deadline, '2099-01-13');
  assert.equal(spawned.status, 'Short');
  assert.match(spawned.notes, /- \[ \] Пункт 1/);
});

test('GAS security: formula injection prefixes (=, +, -, @, tab, cr) are escaped with apostrophe', () => {
  const env = createGasEnv({ pin: PIN });
  const payloads = ['=SUM(A1:A2)', '+cmd|calc', '-1+1', '@SUM(1,2)', '\t=IMPORTXML()', '\r=1'];
  for (const p of payloads) {
    const res = postJson(env, { action: 'create', pin: PIN, task: p, notes: p });
    assert.equal(res.ok, true);
  }
  const sheet = env.ss.getSheetByName('Задачі');
  const rows = sheet.getRange(2, 1, payloads.length, 9).getValues();
  for (let i = 0; i < payloads.length; i++) {
    assert.equal(rows[i][2], `'${payloads[i].trim()}`);
    assert.equal(rows[i][7], `'${payloads[i].trim()}`);
  }
  assert.equal(env.sandbox.sanitizeSheetCell_('\t=1'), "'\t=1");
  assert.equal(env.sandbox.sanitizeSheetCell_('\r=1'), "'\r=1");
});

test('GAS Journal: saveJournalDay, rating bounds, formula escaping, saveJournalMeta', () => {
  const env = createGasEnv({ pin: PIN });

  const badDate = postJson(env, { action: 'saveJournalDay', pin: PIN, date: 'invalid-date' });
  assert.equal(badDate.ok, false);

  const day1 = postJson(env, {
    action: 'saveJournalDay',
    pin: PIN,
    date: '2026-12-27',
    rating: 9,
    focus: '=HACK()',
    doneHabits: ['h1', 'h3', 'unknown'],
    wins: '+win',
    blockers: '-blocker',
    note: '@note',
    analysis: 'Ок'
  });
  assert.equal(day1.ok, true);
  const entry = day1.journal.entries['2026-12-27'];
  assert.equal(entry.rating, 9);
  assert.deepEqual(entry.doneHabits, ['h1', 'h3']);

  const jSheet = env.ss.getSheetByName('Щоденник');
  const jRow = jSheet.getRange(2, 1, 1, 9).getValues()[0];
  assert.equal(jRow[2], "'=HACK()");
  assert.equal(jRow[4], "'+win");
  assert.equal(jRow[5], "'-blocker");
  assert.equal(jRow[7], "'@note");

  // Boundary ratings (0, -5, 11, '') normalize to null
  for (const r of [0, -5, 11, '']) {
    const out = postJson(env, { action: 'saveJournalDay', pin: PIN, date: '2026-12-28', rating: r });
    assert.equal(out.ok, true);
    assert.equal(out.journal.entries['2026-12-28'].rating, null);
  }

  // Update habits + monthFocus via saveJournalMeta
  const metaRes = postJson(env, {
    action: 'saveJournalMeta',
    pin: PIN,
    habits: [{ id: 'h1', name: 'Трейдинг', active: true }],
    monthFocus: { '2026-12': '=MONTH()' }
  });
  assert.equal(metaRes.ok, true);
  assert.equal(metaRes.journal.habits.length, 1);
  assert.equal(metaRes.journal.habits[0].name, 'Трейдинг');
  assert.equal(jSheet.getRange(2, 7).getValue(), "'=MONTH()");
});
