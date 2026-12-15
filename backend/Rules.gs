/**
 * @OnlyCurrentDoc
 * Модуль «Правила життя та звички» для Google Apps Script (Tasks PWA v4).
 * Аркуш «Правила» (стовпці A–I) + окремий Google Календар «Правила» + автозв’язок зі «Щоденником».
 */

const RULES_SHEET_NAME = 'Правила';
const RULES_CALENDAR_NAME = 'Правила';
const PROP_RULES_CATEGORIES = 'RULES_CATEGORIES';
const PROP_RULES_CALENDAR_ID = 'RULES_CALENDAR_ID';
const RULES_HEADERS = ['ID', 'Категорія', 'Тип', 'Правило', 'Час / Тригер', 'Статус', 'Календар', 'Нотатка', 'EventID'];
const RULES_COL_WIDTHS = [110, 140, 95, 280, 140, 95, 90, 260, 140];

const DEFAULT_RULES_CATEGORIES = ['Режим і тіло', 'Спорт', 'Навчання', 'Відносини', 'Друзі'];
const VALID_RULE_TYPES = ['Звичка', 'Принцип'];
const VALID_RULE_STATUSES = ['Нове', 'База', 'Пауза'];

function getOrCreateRulesSheet_(ss) {
  const doc = ss || SpreadsheetApp.getActiveSpreadsheet();
  let sheet = doc.getSheetByName(RULES_SHEET_NAME);
  if (!sheet) {
    sheet = doc.insertSheet(RULES_SHEET_NAME);
    formatRulesSheet_(sheet);
  }
  return sheet;
}

function formatRulesSheet_(sheet) {
  sheet.getRange(1, 1, 1, 9).setValues([RULES_HEADERS]);
  sheet.setFrozenRows(1);
  sheet.getRange(1, 1, 1, 9)
    .setFontWeight('bold')
    .setBackground('#1f2937')
    .setFontColor('#edf2f7')
    .setVerticalAlignment('middle');
  for (let i = 0; i < RULES_COL_WIDTHS.length; i++) {
    sheet.setColumnWidth(i + 1, RULES_COL_WIDTHS[i]);
  }
}

function sanitizeRuleCategories_(raw) {
  const list = Array.isArray(raw) ? raw : DEFAULT_RULES_CATEGORIES;
  const seen = {};
  const out = [];
  for (let i = 0; i < list.length; i++) {
    const clean = String(list[i] || '').trim().slice(0, 40);
    if (!clean || seen[clean.toLowerCase()]) continue;
    seen[clean.toLowerCase()] = true;
    out.push(clean);
  }
  return out.length ? out : DEFAULT_RULES_CATEGORIES.slice();
}

function sanitizeRuleItem_(raw, idx) {
  if (!raw || typeof raw !== 'object') return null;
  const title = String(raw.title || '').trim().slice(0, 140);
  if (!title) return null;
  const id = String(raw.id || ('r_' + (idx + 1))).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || ('r_' + (idx + 1));
  const category = String(raw.category || DEFAULT_RULES_CATEGORIES[0]).trim().slice(0, 40) || DEFAULT_RULES_CATEGORIES[0];
  const type = VALID_RULE_TYPES.indexOf(String(raw.type || '').trim()) !== -1 ? String(raw.type).trim() : 'Звичка';
  const status = VALID_RULE_STATUSES.indexOf(String(raw.status || '').trim()) !== -1 ? String(raw.status).trim() : 'Нове';
  const time = extractRuleTime_(raw.time || raw.trigger);
  const triggerText = String(raw.trigger || '').trim().slice(0, 80);
  const remind = Boolean(raw.remind) && Boolean(time);
  const note = String(raw.note || '').trim().slice(0, 500);
  const eventId = String(raw.eventId || '').trim().slice(0, 160);
  return {
    id: id,
    category: category,
    type: type,
    title: title,
    time: time,
    trigger: triggerText,
    status: status,
    remind: remind,
    note: note,
    eventId: eventId
  };
}

function extractRuleTime_(raw) {
  const m = String(raw || '').match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  if (!m) return '';
  return ('0' + Number(m[1])).slice(-2) + ':' + m[2];
}

function combineRuleTriggerCell_(time, trigger) {
  const t = extractRuleTime_(time);
  const txt = String(trigger || '').trim();
  if (!t) return txt;
  if (!txt) return t;
  if (txt.indexOf(t) !== -1) return txt;
  return t + ' · ' + txt;
}

function splitRuleTriggerCell_(raw) {
  const str = String(raw || '').trim();
  const time = extractRuleTime_(str);
  if (!time) return { time: '', trigger: str };
  const cleaned = str.replace(new RegExp('\\b0?' + Number(time.slice(0, 2)) + ':' + time.slice(3) + '\\b'), '').replace(/^[\s·\-—]+|[\s·\-—]+$/g, '').trim();
  return { time: time, trigger: cleaned };
}

function readRulesPayload_(ss) {
  const doc = ss || SpreadsheetApp.getActiveSpreadsheet();
  const props = PropertiesService.getScriptProperties();
  let categories = null;
  try {
    const rawCats = props.getProperty(PROP_RULES_CATEGORIES);
    if (rawCats) categories = sanitizeRuleCategories_(JSON.parse(rawCats));
  } catch (_) {}
  if (!categories) categories = DEFAULT_RULES_CATEGORIES.slice();

  const sheet = doc.getSheetByName(RULES_SHEET_NAME);
  const items = [];
  if (sheet && sheet.getLastRow() >= 2) {
    const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, 9).getValues();
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const title = String(r[3] || '').trim();
      if (!title) continue;
      const parts = splitRuleTriggerCell_(r[4]);
      const item = sanitizeRuleItem_({
        id: r[0] || ('r_' + (i + 1)),
        category: r[1] || DEFAULT_RULES_CATEGORIES[0],
        type: r[2] || 'Звичка',
        title: title,
        time: parts.time,
        trigger: parts.trigger,
        status: r[5] || 'Нове',
        remind: r[6] === true || String(r[6]).toUpperCase() === 'TRUE',
        note: r[7] || '',
        eventId: r[8] || ''
      }, i);
      if (item) {
        items.push(item);
        if (categories.indexOf(item.category) === -1) categories.push(item.category);
      }
    }
  }
  return { categories: categories, items: items };
}

function writeRulesToSheet_(sheet, items) {
  const lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    sheet.getRange(2, 1, lastRow - 1, 9).clearContent();
  }
  if (!items.length) return;
  const rows = items.map(function(item) {
    return [
      sanitizeFormulaCell_(item.id),
      sanitizeFormulaCell_(item.category),
      sanitizeFormulaCell_(item.type),
      sanitizeFormulaCell_(item.title),
      sanitizeFormulaCell_(combineRuleTriggerCell_(item.time, item.trigger)),
      sanitizeFormulaCell_(item.status),
      Boolean(item.remind),
      sanitizeFormulaCell_(item.note),
      sanitizeFormulaCell_(item.eventId)
    ];
  });
  sheet.getRange(2, 1, rows.length, 9).setValues(rows);
  sheet.getRange(2, 5, rows.length, 1).setNumberFormat('@');
  sheet.getRange(2, 7, rows.length, 1).insertCheckboxes();
}

function syncRulesHabitsIntoJournal_(ss, items) {
  const meta = loadJournalMeta_(ss.getSheetByName(JOURNAL_SHEET_NAME));
  const habits = Array.isArray(meta.habits) ? meta.habits.slice() : [];
  const ruleHabitMap = {};

  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    if (it.type !== 'Звичка') continue;
    const hId = ('rule_' + it.id).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 24);
    ruleHabitMap[hId] = {
      id: hId,
      name: it.title.slice(0, 60),
      active: it.status !== 'Пауза'
    };
  }

  const nextHabits = [];
  const seen = {};
  for (let i = 0; i < habits.length; i++) {
    const h = habits[i];
    if (String(h.id || '').indexOf('rule_') === 0) {
      if (ruleHabitMap[h.id]) {
        nextHabits.push(ruleHabitMap[h.id]);
        seen[h.id] = true;
      } else {
        // Зберігаємо неактивною, щоб не втратити історію у Щоденнику
        nextHabits.push({ id: h.id, name: h.name, active: false });
        seen[h.id] = true;
      }
    } else {
      nextHabits.push(h);
      seen[h.id] = true;
    }
  }

  const ruleKeys = Object.keys(ruleHabitMap);
  for (let i = 0; i < ruleKeys.length; i++) {
    const k = ruleKeys[i];
    if (!seen[k]) nextHabits.push(ruleHabitMap[k]);
  }

  PropertiesService.getScriptProperties().setProperty(
    PROP_JOURNAL_HABITS,
    JSON.stringify(sanitizeHabitsList_(nextHabits))
  );
  return readJournalPayload_(ss);
}

function handleSaveRules_(ss, payload) {
  const doc = ss || SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getOrCreateRulesSheet_(doc);
  const existing = readRulesPayload_(doc);
  const existingEventById = {};
  for (let i = 0; i < existing.items.length; i++) {
    if (existing.items[i].eventId) existingEventById[existing.items[i].id] = existing.items[i].eventId;
  }

  const rawItems = Array.isArray(payload && payload.items) ? payload.items : [];
  const cleanItems = [];
  const seenIds = {};
  for (let i = 0; i < rawItems.length; i++) {
    const item = sanitizeRuleItem_(rawItems[i], i);
    if (!item || seenIds[item.id]) continue;
    seenIds[item.id] = true;
    if (!item.eventId && existingEventById[item.id]) {
      item.eventId = existingEventById[item.id];
    }
    cleanItems.push(item);
  }

  const categories = sanitizeRuleCategories_(payload && payload.categories);
  for (let i = 0; i < cleanItems.length; i++) {
    if (categories.indexOf(cleanItems[i].category) === -1) categories.push(cleanItems[i].category);
  }

  // Якщо видалили правило, яке мало нагадування в Календарі — прибираємо стару серію подій
  const removedEventIds = [];
  for (let i = 0; i < existing.items.length; i++) {
    const oldItem = existing.items[i];
    if (oldItem.eventId && !seenIds[oldItem.id]) removedEventIds.push(oldItem.eventId);
  }
  if (removedEventIds.length) {
    try {
      const calId = PropertiesService.getScriptProperties().getProperty(PROP_RULES_CALENDAR_ID);
      const cal = calId ? CalendarApp.getCalendarById(calId) : null;
      if (cal) {
        for (let i = 0; i < removedEventIds.length; i++) {
          try {
            const s = cal.getEventSeriesById(removedEventIds[i]);
            if (s) s.deleteEventSeries();
          } catch (_) {}
        }
      }
    } catch (_) {}
  }

  PropertiesService.getScriptProperties().setProperty(PROP_RULES_CATEGORIES, JSON.stringify(categories));
  writeRulesToSheet_(sheet, cleanItems);

  const journal = syncRulesHabitsIntoJournal_(doc, cleanItems);
  return {
    rules: { categories: categories, items: cleanItems },
    journal: journal
  };
}

function getOrCreateRulesCalendar_() {
  const props = PropertiesService.getScriptProperties();
  const savedId = props.getProperty(PROP_RULES_CALENDAR_ID);
  if (savedId) {
    try {
      const byId = CalendarApp.getCalendarById(savedId);
      if (byId) return byId;
    } catch (_) {}
  }
  const matches = CalendarApp.getCalendarsByName(RULES_CALENDAR_NAME);
  if (matches && matches.length > 0) {
    props.setProperty(PROP_RULES_CALENDAR_ID, matches[0].getId());
    return matches[0];
  }
  const created = CalendarApp.createCalendar(RULES_CALENDAR_NAME, {
    summary: 'Щоденні правила та звички з Tasks PWA',
    color: CalendarApp.Color.INDIGO
  });
  props.setProperty(PROP_RULES_CALENDAR_ID, created.getId());
  return created;
}

function handleSyncRulesCalendar_(ss) {
  const doc = ss || SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getOrCreateRulesSheet_(doc);
  const data = readRulesPayload_(doc);
  const cal = getOrCreateRulesCalendar_();
  let synced = 0;
  let removed = 0;

  const today = new Date();
  for (let i = 0; i < data.items.length; i++) {
    const item = data.items[i];
    const shouldRemind = Boolean(item.remind) && Boolean(item.time) && item.status !== 'Пауза';

    if (item.eventId) {
      try {
        const oldSeries = cal.getEventSeriesById(item.eventId);
        if (oldSeries) {
          oldSeries.deleteEventSeries();
          if (!shouldRemind) removed++;
        }
      } catch (_) {}
      item.eventId = '';
    }

    if (!shouldRemind) continue;

    const parts = item.time.split(':');
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate(), Number(parts[0]), Number(parts[1]), 0);
    const end = new Date(start.getTime() + 15 * 60 * 1000);
    const title = '[' + item.category + '] ' + item.title;
    const descParts = ['Тип: ' + item.type, 'Статус: ' + item.status];
    if (item.trigger) descParts.push('Тригер: ' + item.trigger);
    if (item.note) descParts.push('Нотатка: ' + item.note);

    const recurrence = CalendarApp.newRecurrence().addDailyRule();
    const series = cal.createEventSeries(title, start, end, recurrence, {
      description: descParts.join('\n')
    });
    series.removeAllReminders();
    series.addPopupReminder(0);
    item.eventId = series.getId();
    synced++;
  }

  writeRulesToSheet_(sheet, data.items);
  return {
    synced: synced,
    removed: removed,
    calendarName: RULES_CALENDAR_NAME,
    rules: data
  };
}
