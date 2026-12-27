import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

class MockRange {
  constructor(sheet, row, col, numRows = 1, numCols = 1) {
    this.sheet = sheet;
    this.row = row;
    this.col = col;
    this.numRows = numRows;
    this.numCols = numCols;
  }

  _forEachCell(fn) {
    for (let r = 0; r < this.numRows; r++) {
      for (let c = 0; c < this.numCols; c++) {
        fn(this.row + r, this.col + c, r, c);
      }
    }
  }

  getValues() {
    this.sheet._ensureSize(this.row + this.numRows - 1, this.col + this.numCols - 1);
    const out = [];
    for (let r = 0; r < this.numRows; r++) {
      const rowArr = [];
      for (let c = 0; c < this.numCols; c++) {
        rowArr.push(this.sheet._getCell(this.row + r, this.col + c));
      }
      out.push(rowArr);
    }
    return out;
  }

  getValue() {
    return this.getValues()[0][0];
  }

  setValues(values) {
    this.sheet._ensureSize(this.row + this.numRows - 1, this.col + this.numCols - 1);
    for (let r = 0; r < this.numRows; r++) {
      for (let c = 0; c < this.numCols; c++) {
        this.sheet._setCell(this.row + r, this.col + c, values[r][c]);
      }
    }
    return this;
  }

  setValue(val) {
    this._forEachCell((rr, cc) => this.sheet._setCell(rr, cc, val));
    return this;
  }

  setNumberFormat() { return this; }
  insertCheckboxes() { return this; }
  setFontWeight() { return this; }
  setBackground() { return this; }
  setFontColor() { return this; }
  setVerticalAlignment() { return this; }
  setHorizontalAlignment() { return this; }
  setWrap() { return this; }

  getDataValidation() {
    return this.sheet._validations.get(`${this.row}:${this.col}`) || null;
  }

  setDataValidation(rule) {
    this._forEachCell((rr, cc) => {
      if (rule) this.sheet._validations.set(`${rr}:${cc}`, rule);
      else this.sheet._validations.delete(`${rr}:${cc}`);
    });
    return this;
  }

  clearDataValidations() {
    return this.setDataValidation(null);
  }
}

class MockSheet {
  constructor(parent, name, initialRows = []) {
    this._parent = parent;
    this._name = name;
    this._rows = initialRows.map((r) => [...r]);
    this._maxRows = Math.max(101, this._rows.length);
    this._validations = new Map();
    this._colWidths = new Map();
    this._frozenRows = 0;
  }

  getParent() { return this._parent; }
  getName() { return this._name; }
  getMaxRows() { return this._maxRows; }
  setFrozenRows(n) { this._frozenRows = n; }
  setColumnWidth(col, w) { this._colWidths.set(col, w); }

  getLastRow() {
    for (let r = this._rows.length - 1; r >= 0; r--) {
      if (this._rows[r].some((v) => v !== '' && v !== null && v !== undefined)) {
        return r + 1;
      }
    }
    return 0;
  }

  getLastColumn() {
    let maxC = 0;
    for (const row of this._rows) {
      for (let c = row.length - 1; c >= 0; c--) {
        if (row[c] !== '' && row[c] !== null && row[c] !== undefined) {
          maxC = Math.max(maxC, c + 1);
          break;
        }
      }
    }
    return maxC;
  }

  _ensureSize(rowCount, colCount) {
    this._maxRows = Math.max(this._maxRows, rowCount);
    while (this._rows.length < rowCount) this._rows.push([]);
    for (let i = 0; i < this._rows.length; i++) {
      while (this._rows[i].length < colCount) this._rows[i].push('');
    }
  }

  _getCell(row, col) {
    const r = this._rows[row - 1];
    if (!r) return '';
    return r[col - 1] === undefined ? '' : r[col - 1];
  }

  _setCell(row, col, val) {
    this._ensureSize(row, col);
    this._rows[row - 1][col - 1] = val;
  }

  getRange(row, col, numRows = 1, numCols = 1) {
    return new MockRange(this, row, col, numRows, numCols);
  }

  deleteRow(row) {
    if (row >= 1 && row <= this._rows.length) {
      this._rows.splice(row - 1, 1);
    }
    this._maxRows = Math.max(0, this._maxRows - 1);
  }

  insertRowsAfter(afterRow, count) {
    this._maxRows += count;
    const blanks = Array.from({ length: count }, () => []);
    this._rows.splice(afterRow, 0, ...blanks);
  }
}

class MockSpreadsheet {
  constructor(url = 'https://docs.google.com/spreadsheets/d/mock-sheet/edit') {
    this._url = url;
    this._sheets = new Map();
    const tasksHeaders = [['Готово', 'Сфера', 'Задача', 'Статус', 'Пріоритет', 'Дедлайн', 'Час', 'Нотатки', 'В Календарі']];
    this._sheets.set('Задачі', new MockSheet(this, 'Задачі', tasksHeaders));
  }

  getUrl() { return this._url; }
  getSheetByName(name) { return this._sheets.get(name) || null; }
  insertSheet(name) {
    const sheet = new MockSheet(this, name, []);
    this._sheets.set(name, sheet);
    return sheet;
  }
}

function formatGasDate(date, tz, fmt) {
  const d = date instanceof Date ? date : new Date(date);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz || 'Europe/Kyiv',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).formatToParts(d);
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const hh = map.hour === '24' ? '00' : map.hour;
  if (fmt === 'yyyy-MM-dd') return `${map.year}-${map.month}-${map.day}`;
  if (fmt === 'HH:mm') return `${hh}:${map.minute}`;
  if (fmt === 'yyyy-MM-dd HH:mm') return `${map.year}-${map.month}-${map.day} ${hh}:${map.minute}`;
  return `${map.year}-${map.month}-${map.day}`;
}

export function createGasEnv({ pin = 'test-pin-1234', tz = 'Europe/Kyiv' } = {}) {
  const ss = new MockSpreadsheet();
  const propsMap = new Map();
  if (pin) propsMap.set('SECRET_PIN', pin);
  const cacheMap = new Map();
  const calendarEvents = [];

  const sandbox = {
    Date, Math, Number, String, Boolean, Array, Object, JSON, RegExp, Error,
    parseInt, parseFloat, isNaN, isFinite,
    SpreadsheetApp: {
      DataValidationCriteria: { VALUE_IN_LIST: 'VALUE_IN_LIST' },
      newDataValidation() {
        let criteriaType = null;
        let criteriaVals = [];
        return {
          requireValueInList(list) { criteriaType = 'VALUE_IN_LIST'; criteriaVals = [list]; return this; },
          setAllowInvalid() { return this; },
          build() {
            return {
              getCriteriaType: () => criteriaType,
              getCriteriaValues: () => criteriaVals
            };
          }
        };
      },
      getActiveSpreadsheet: () => ss,
      getUi: () => ({
        createMenu: () => ({ addItem() { return this; }, addSeparator() { return this; }, addToUi() {} }),
        alert() {},
        prompt: () => ({ getSelectedButton: () => 'CANCEL', getResponseText: () => '' }),
        ButtonSet: { OK_CANCEL: 'OK_CANCEL' },
        Button: { OK: 'OK', CANCEL: 'CANCEL' }
      })
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (propsMap.has(k) ? propsMap.get(k) : null),
        setProperty: (k, v) => propsMap.set(k, String(v)),
        deleteProperty: (k) => propsMap.delete(k)
      })
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (cacheMap.has(k) ? cacheMap.get(k) : null),
        put: (k, v) => cacheMap.set(k, String(v)),
        remove: (k) => cacheMap.delete(k)
      })
    },
    LockService: {
      getScriptLock: () => ({
        waitLock() {},
        tryLock: () => true,
        releaseLock() {}
      })
    },
    Session: { getScriptTimeZone: () => tz },
    Utilities: { formatDate: (date, zone, fmt) => formatGasDate(date, zone, fmt) },
    ContentService: {
      MimeType: { JSON: 'JSON' },
      createTextOutput(text) {
        return {
          _text: text,
          _mime: 'TEXT',
          setMimeType(m) { this._mime = m; return this; },
          getContent() { return this._text; }
        };
      }
    },
    CalendarApp: {
      getDefaultCalendar: () => ({
        createEvent(title, start, end, opts) {
          const ev = { id: `ev_${calendarEvents.length + 1}`, title, start, end, opts, allDay: false, reminders: [] };
          calendarEvents.push(ev);
          return { removeAllReminders() { ev.reminders = []; }, addPopupReminder(m) { ev.reminders.push(m); }, getId: () => ev.id };
        },
        createAllDayEvent(title, date, opts) {
          const ev = { id: `ev_${calendarEvents.length + 1}`, title, date, opts, allDay: true, reminders: [] };
          calendarEvents.push(ev);
          return { removeAllReminders() { ev.reminders = []; }, addPopupReminder(m) { ev.reminders.push(m); }, getId: () => ev.id };
        }
      })
    },
    // Cross-file GAS stubs (Obsidian / Rules / Kovcheg / Telegram / Voice)
    readRulesPayload_: () => ({ categories: [], items: [] }),
    readKovchegState_: () => ({}),
    getObsidianConfig_: () => ({ enabled: false }),
    attachObsidianJournal_: () => '',
    syncObsidianJournalDay_: () => '',
    isObsidianTasksEnabled_: () => false,
    hasGeminiKey_: () => false,
    readAiMemories_: () => [],
    getTelegramStatus_: () => ({ hasToken: false, chatId: '', enabled: false })
  };

  vm.createContext(sandbox);
  for (const rel of ['backend/Code.gs', 'backend/Journal.gs']) {
    const code = fs.readFileSync(path.join(ROOT_DIR, rel), 'utf8');
    vm.runInContext(code, sandbox, { filename: rel });
  }

  return { sandbox, ss, propsMap, cacheMap, calendarEvents };
}

export function postJson(env, payload) {
  const raw = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const out = env.sandbox.doPost({ postData: { contents: raw } });
  return JSON.parse(out.getContent());
}
