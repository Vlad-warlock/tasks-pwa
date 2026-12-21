/**
 * Автопілот 24/7 для «Задачі PRO · Небесний Ковчег» (Google Apps Script Triggers):
 * - nightlyAutopilot (щоночі о 00:15): авто-архів виконаних задач + синк Календаря + синк Щоденника в Obsidian
 * - hourlyObsidianSync (щогодини): фоновий синк сьогоднішнього щоденника в Obsidian (якщо підключено)
 */

const PROP_AUTOPILOT_ENABLED = 'AUTOPILOT_ENABLED';
const PROP_AUTOPILOT_LAST_RUN = 'AUTOPILOT_LAST_RUN';
const AUTOPILOT_TRIGGER_HANDLERS = ['nightlyAutopilot', 'hourlyObsidianSync'];

function clearAutopilotTriggers_() {
  const all = ScriptApp.getProjectTriggers();
  for (let i = 0; i < all.length; i++) {
    if (AUTOPILOT_TRIGGER_HANDLERS.indexOf(all[i].getHandlerFunction()) !== -1) {
      ScriptApp.deleteTrigger(all[i]);
    }
  }
}

function setupAutopilotTriggers() {
  clearAutopilotTriggers_();
  ScriptApp.newTrigger('nightlyAutopilot').timeBased().everyDays(1).atHour(0).nearMinute(15).create();
  ScriptApp.newTrigger('hourlyObsidianSync').timeBased().everyHours(1).create();
  PropertiesService.getScriptProperties().setProperty(PROP_AUTOPILOT_ENABLED, 'true');
  return getAutopilotStatus_();
}

function getAutopilotStatus_() {
  const props = PropertiesService.getScriptProperties();
  const enabled = String(props.getProperty(PROP_AUTOPILOT_ENABLED) || 'false') === 'true';
  let lastRun = null;
  try {
    const raw = props.getProperty(PROP_AUTOPILOT_LAST_RUN);
    if (raw) lastRun = JSON.parse(raw);
  } catch (_) {}

  let activeTriggers = 0;
  try {
    const all = ScriptApp.getProjectTriggers();
    for (let i = 0; i < all.length; i++) {
      if (AUTOPILOT_TRIGGER_HANDLERS.indexOf(all[i].getHandlerFunction()) !== -1) activeTriggers++;
    }
  } catch (_) {}

  return {
    enabled: enabled,
    activeTriggers: activeTriggers,
    lastRun: lastRun
  };
}

function saveAutopilotLog_(entry) {
  try {
    PropertiesService.getScriptProperties().setProperty(
      PROP_AUTOPILOT_LAST_RUN,
      JSON.stringify(entry)
    );
  } catch (_) {}
}

function nightlyAutopilot() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) return { ok: false, error: 'Сервер зайнятий' };

  const tz = Session.getScriptTimeZone();
  const now = new Date();
  const today = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  const report = {
    at: Utilities.formatDate(now, tz, 'yyyy-MM-dd HH:mm'),
    kind: 'nightly',
    archived: 0,
    calendarSynced: 0,
    obsidianSynced: false,
    errors: []
  };

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const useObs = typeof isObsidianTasksEnabled_ === 'function' && isObsidianTasksEnabled_();

    // 1. Авто-архівація виконаних задач
    try {
      if (useObs && typeof obsTArchiveDone_ === 'function') {
        const arcRes = obsTArchiveDone_();
        report.archived = Number(arcRes && arcRes.archived) || 0;
      } else {
        report.archived = archiveCompletedTasks_(getTasksSheet_(ss));
      }
    } catch (e1) {
      report.errors.push('archive: ' + (e1 && e1.message ? e1.message : String(e1)));
    }

    // 2. Синхронізація активних дедлайнів у Google Calendar
    try {
      if (useObs && typeof obsTSyncCalendar_ === 'function') {
        const calRes = obsTSyncCalendar_({});
        report.calendarSynced = Number(calRes && calRes.synced) || 0;
      } else {
        const calBatch = syncAllPendingToCalendar_(getTasksSheet_(ss));
        report.calendarSynced = Number(calBatch && calBatch.synced) || 0;
      }
    } catch (e2) {
      report.errors.push('calendar: ' + (e2 && e2.message ? e2.message : String(e2)));
    }

    // 3. Фоновий синк Щоденника в Obsidian (якщо налаштовано токен)
    try {
      const obsCfg = typeof getObsidianConfig_ === 'function' ? getObsidianConfig_() : null;
      if (obsCfg && obsCfg.hasToken && typeof syncObsidianJournalDay_ === 'function') {
        const journal = readJournalPayload_(ss);
        const yesterday = Utilities.formatDate(new Date(now.getTime() - 86400000), tz, 'yyyy-MM-dd');
        if (journal.entries && journal.entries[yesterday]) {
          syncObsidianJournalDay_(yesterday, journal);
        }
        if (journal.entries && journal.entries[today]) {
          syncObsidianJournalDay_(today, journal);
        }
        report.obsidianSynced = true;
      }
    } catch (e3) {
      report.errors.push('obsidian: ' + (e3 && e3.message ? e3.message : String(e3)));
    }

    saveAutopilotLog_(report);
    return { ok: true, report: report };
  } finally {
    lock.releaseLock();
  }
}

function hourlyObsidianSync() {
  const obsCfg = typeof getObsidianConfig_ === 'function' ? getObsidianConfig_() : null;
  if (!obsCfg || !obsCfg.hasToken) return;

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const tz = Session.getScriptTimeZone();
    const today = Utilities.formatDate(new Date(), tz, 'yyyy-MM-dd');
    if (typeof syncObsidianJournalDay_ === 'function') {
      const journal = readJournalPayload_(ss);
      if (journal.entries && journal.entries[today]) {
        syncObsidianJournalDay_(today, journal);
      }
    }
  } catch (_) {
    // Тихий фоновий синк без падіння тригера
  } finally {
    lock.releaseLock();
  }
}

function runAutopilotFromSheet() {
  const ui = SpreadsheetApp.getUi();
  const res = nightlyAutopilot();
  if (!res || !res.ok) {
    ui.alert('Автопілот: ' + ((res && res.error) || 'не вдалося виконати'));
    return;
  }
  const r = res.report;
  ui.alert(
    'Автопілот виконано (' + r.at + ')\n' +
    '• Архівовано задач: ' + r.archived + '\n' +
    '• Синхронізовано в Календар: ' + r.calendarSynced + '\n' +
    '• Obsidian-синк: ' + (r.obsidianSynced ? 'OK' : 'не підключено') +
    (r.errors.length ? '\n• Попередження: ' + r.errors.join('; ') : '')
  );
}

function handleSaveAutopilotConfig_(payload) {
  const props = PropertiesService.getScriptProperties();
  if (payload && payload.enabled === false) {
    props.setProperty(PROP_AUTOPILOT_ENABLED, 'false');
    try { clearAutopilotTriggers_(); } catch (_) {}
    return getAutopilotStatus_();
  }
  return setupAutopilotTriggers();
}
